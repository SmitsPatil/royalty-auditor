import json
import os
import re
import urllib.error
import urllib.request
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.helpers import latest_active_audit_query
from app.models.schema import AuditResult, Contract, Log, Payment
from app.services.analytics_service import AnalyticsService


def _serialize_audit_row(row: AuditResult) -> dict:
    violations = [v.strip() for v in (row.violations or "").split("|") if v.strip()]
    return {
        "contract_id": row.contract_id,
        "content_id": row.content_id,
        "studio": row.studio or "Unknown",
        "total_plays": int(row.total_plays or 0),
        "expected": round(float(row.expected or 0), 2),
        "paid": round(float(row.paid or 0), 2),
        "difference": round(float(row.difference or 0), 2),
        "status": row.status,
        "violations": violations,
    }


def get_gemini_api_key() -> str:
    """Return configured Gemini API key from standard environment variable names."""
    for var_name in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "VITE_GEMINI_API_KEY"):
        val = (os.getenv(var_name) or "").strip()
        if val:
            return val
    return ""


def _call_gemini_if_configured(question: str, context_data: dict) -> str | None:
    """Optionally synthesize a natural-language response via Gemini REST API when GEMINI_API_KEY is set."""
    api_key = get_gemini_api_key()
    if not api_key:
        return None

    prompt = (
        "You are the LRAC Digital License Royalty Auditor AI assistant. "
        "Answer the user's question concisely and accurately using ONLY the verified database facts below. "
        "Use ₹ for currency values. Do not invent numbers or contracts not present in the facts.\n\n"
        f"Question: {question}\n\n"
        f"Verified Database Facts (JSON):\n{json.dumps(context_data, default=str)}"
    )

    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 512},
    }).encode("utf-8")

    env_model = (os.getenv("GEMINI_MODEL") or "").strip()
    candidate_models = []
    for m in (env_model, "gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-2.5-flash"):
        if m and m not in candidate_models:
            candidate_models.append(m)

    for model in candidate_models:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                candidates = body.get("candidates") or []
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts") or []
                    text = "".join(
                        p.get("text", "") for p in parts if not p.get("thought")
                    ).strip()
                    if text:
                        return text
        except urllib.error.HTTPError as exc:
            # Try next model on 404 (deprecated/unavailable model) or transient server errors
            if exc.code in (404, 429, 500, 502, 503):
                continue
            return None
        except Exception:
            continue
    return None


class NLQService:
    def __init__(self):
        self.analytics_service = AnalyticsService()

    async def answer_question(self, question: str, db: Session) -> dict:
        q = (question or "").strip()
        q_low = q.lower()

        if not q:
            return {
                "answer": "Please ask a question about contracts, royalty leakage, studios, or violations.",
                "mode": "sql-engine",
                "intent": "empty",
                "metrics": {},
                "records": [],
                "suggested_questions": [],
            }

        summary = await self.analytics_service.get_summary(db)

        # 1. Check for specific Contract ID or Content ID mentioned in question
        tokens = re.findall(r"[A-Za-z0-9_-]{2,}", q)
        contract_matches = []
        for tok in tokens:
            if re.match(r"^(?:C\d+|CON-\d+|CTR-[\w-]+|PDF_[\w-]+)$", tok, re.IGNORECASE) or "_" in tok or "-" in tok:
                rows = (
                    latest_active_audit_query(db)
                    .filter(
                        or_(
                            func.lower(AuditResult.contract_id) == tok.lower(),
                            func.lower(AuditResult.content_id) == tok.lower(),
                            AuditResult.content_id.ilike(f"%{tok}%"),
                            AuditResult.contract_id.ilike(f"%{tok}%"),
                        )
                    )
                    .limit(8)
                    .all()
                )
                for r in rows:
                    if r.contract_id not in {m.contract_id for m in contract_matches}:
                        contract_matches.append(r)

        # Also check studio names present in DB
        studio_names = [s for s in summary.get("by_studio", {}).keys() if s and s != "Unknown"]
        matched_studio = next((s for s in studio_names if s.lower() in q_low), None)

        intent = "overview"
        records = []
        metrics = {}
        fallback_answer = ""

        if contract_matches:
            intent = "entity_lookup"
            primary = contract_matches[0]
            contract_obj = db.query(Contract).filter(Contract.contract_id == primary.contract_id).first()
            log_count = db.query(Log).filter(
                or_(
                    Log.contract_id == primary.contract_id,
                    (or_(Log.contract_id.is_(None), Log.contract_id == "")) & (Log.content_id == primary.content_id),
                )
            ).count()
            pay_count = db.query(Payment).filter(Payment.contract_id == primary.contract_id).count()

            records = [_serialize_audit_row(r) for r in contract_matches]
            rec0 = records[0]
            metrics = {
                "contract_id": rec0["contract_id"],
                "content_id": rec0["content_id"],
                "expected": rec0["expected"],
                "paid": rec0["paid"],
                "difference": rec0["difference"],
                "plays": rec0["total_plays"],
                "log_events": log_count,
                "payment_entries": pay_count,
                "territory": contract_obj.territory if contract_obj else "Global",
                "rate_per_play": contract_obj.rate_per_play if contract_obj else 0,
                "tier_rate": contract_obj.tier_rate if contract_obj else 0,
                "tier_threshold": contract_obj.tier_threshold if contract_obj else 0,
                "valid_window": f"{contract_obj.start_date} to {contract_obj.end_date}" if contract_obj else "N/A",
            }

            viol_str = "; ".join(rec0["violations"]) if rec0["violations"] else "no rule breaches"
            if rec0["status"] == "UNDERPAID":
                fallback_answer = (
                    f"{rec0['content_id']} (Contract {rec0['contract_id']}, {rec0['studio']}) is UNDERPAID by "
                    f"₹{abs(rec0['difference']):,.2f}. Across {rec0['total_plays']:,} valid plays "
                    f"(territory: {metrics['territory']}, valid {metrics['valid_window']}), expected royalties were "
                    f"₹{rec0['expected']:,.2f}, while {pay_count} ledger payment(s) totaled ₹{rec0['paid']:,.2f}. "
                    f"Flagged reasons: {viol_str}."
                )
            elif rec0["status"] == "OVERPAID":
                fallback_answer = (
                    f"{rec0['content_id']} (Contract {rec0['contract_id']}, {rec0['studio']}) is OVERPAID by "
                    f"₹{abs(rec0['difference']):,.2f}. Based on {rec0['total_plays']:,} valid plays, expected royalties were "
                    f"₹{rec0['expected']:,.2f}, but ₹{rec0['paid']:,.2f} was disbursed across {pay_count} payment(s). "
                    f"Flagged reasons: {viol_str}."
                )
            else:
                fallback_answer = (
                    f"{rec0['content_id']} (Contract {rec0['contract_id']}, {rec0['studio']}) is CLEAN (OK). "
                    f"All {rec0['total_plays']:,} valid plays reconciled accurately: expected ₹{rec0['expected']:,.2f} "
                    f"and paid ₹{rec0['paid']:,.2f} ({viol_str})."
                )
            if len(records) > 1:
                fallback_answer += f" Found {len(records)} matching contract records in total (shown below)."

        elif matched_studio:
            intent = "studio_lookup"
            rows = (
                latest_active_audit_query(db)
                .filter(func.lower(AuditResult.studio) == matched_studio.lower(), AuditResult.status != "OK")
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(10)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            studio_leakage = summary.get("by_studio", {}).get(matched_studio, 0.0)
            metrics = {"studio": matched_studio, "underpaid_leakage": studio_leakage, "flagged_sample_count": len(records)}
            fallback_answer = (
                f"{matched_studio} currently shows ₹{studio_leakage:,.2f} in underpaid royalty leakage. "
                f"Showing the top {len(records)} flagged contract(s) for {matched_studio} below."
            )

        elif any(k in q_low for k in ["studio", "label", "partner"]):
            intent = "studio_ranking"
            by_studio = summary.get("by_studio", {})
            ranked = sorted(by_studio.items(), key=lambda x: x[1], reverse=True)
            rows = (
                latest_active_audit_query(db)
                .filter(AuditResult.status == "UNDERPAID")
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(6)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            metrics = {"studio_leakage": dict(ranked)}
            if ranked:
                breakdown = ", ".join(f"{name}: ₹{amt:,.2f}" for name, amt in ranked)
                fallback_answer = (
                    f"{ranked[0][0]} has the highest underpaid royalty leakage at ₹{ranked[0][1]:,.2f}. "
                    f"Full studio breakdown — {breakdown}."
                )
            else:
                fallback_answer = "No studio leakage was detected across active contracts."

        elif any(k in q_low for k in ["underpaid", "underpay", "leakage", "loss", "missing", "worst"]):
            intent = "underpaid_analysis"
            rows = (
                latest_active_audit_query(db)
                .filter(AuditResult.status == "UNDERPAID")
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(8)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            metrics = {
                "underpaid_contracts": summary["underpaid"],
                "underpaid_sum": summary["underpaid_sum"],
                "total_leakage": summary["total_leakage"],
            }
            top_desc = ", ".join(f"{r['content_id']} ({r['contract_id']}: -₹{abs(r['difference']):,.2f})" for r in records[:3])
            fallback_answer = (
                f"There are {summary['underpaid']} underpaid contracts totaling ₹{summary['underpaid_sum']:,.2f} in direct "
                f"underpayment leakage (out of ₹{summary['total_leakage']:,.2f} total financial variance). "
                + (f"Highest impact items: {top_desc}." if top_desc else "")
            )

        elif any(k in q_low for k in ["overpaid", "overpay", "excess"]):
            intent = "overpaid_analysis"
            rows = (
                latest_active_audit_query(db)
                .filter(AuditResult.status == "OVERPAID")
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(8)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            metrics = {
                "overpaid_contracts": summary["overpaid"],
                "overpaid_sum": summary["overpaid_sum"],
            }
            top_desc = ", ".join(f"{r['content_id']} ({r['contract_id']}: +₹{r['difference']:,.2f})" for r in records[:3])
            fallback_answer = (
                f"There are {summary['overpaid']} overpaid contracts totaling ₹{summary['overpaid_sum']:,.2f} in excess payouts. "
                + (f"Largest overpayments: {top_desc}." if top_desc else "")
            )

        elif any(k in q_low for k in ["territory", "region", "country", "expiry", "expired", "violation", "breach"]):
            intent = "violation_breakdown"
            v_filter = AuditResult.violations != ""
            if "territory" in q_low or "region" in q_low or "country" in q_low:
                v_filter = AuditResult.violations.ilike("%territory%")
            elif "expir" in q_low:
                v_filter = AuditResult.violations.ilike("%expiry%")

            rows = (
                latest_active_audit_query(db)
                .filter(v_filter)
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(8)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            v_counts = summary.get("violations", {})
            metrics = v_counts
            fallback_answer = (
                f"Violation breakdown across {summary['audited_count']} audited contracts: "
                f"Underpayment ({v_counts.get('underpayment', 0)}), Overpayment ({v_counts.get('overpayment', 0)}), "
                f"Territory mismatch ({v_counts.get('territory', 0)}), Expiry ({v_counts.get('expiry', 0)}), "
                f"Missing payment ({v_counts.get('missing_payment', 0)})."
            )

        elif any(cat in q_low for cat in ["movie", "song", "podcast", "audiobook", "series"]):
            matched_cat = next(cat.capitalize() for cat in ["movie", "song", "podcast", "audiobook", "series"] if cat in q_low)
            intent = "category_analysis"
            cat_stats = summary.get("category_metrics", {}).get(matched_cat, {})
            rows = (
                latest_active_audit_query(db, category=matched_cat)
                .filter(AuditResult.status != "OK")
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(8)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            metrics = {"category": matched_cat, **cat_stats}
            fallback_answer = (
                f"Category '{matched_cat}' has {cat_stats.get('count', 0)} audited contracts with "
                f"{cat_stats.get('violations', 0)} flagged violations and ₹{cat_stats.get('leakage', 0):,.2f} total variance."
            )

        else:
            intent = "portfolio_summary"
            rows = (
                latest_active_audit_query(db)
                .filter(AuditResult.status != "OK")
                .order_by(func.abs(AuditResult.difference).desc())
                .limit(6)
                .all()
            )
            records = [_serialize_audit_row(r) for r in rows]
            metrics = {
                "total_contracts": summary["total_count"],
                "clean": summary["clean"],
                "underpaid": summary["underpaid"],
                "overpaid": summary["overpaid"],
                "compliance_score": summary["compliance_score"],
                "total_leakage": summary["total_leakage"],
            }
            fallback_answer = (
                f"Portfolio audit covers {summary['total_count']:,} active contracts with a {summary['compliance_score']}% "
                f"compliance score ({summary['clean']} clean, {summary['underpaid']} underpaid, {summary['overpaid']} overpaid). "
                f"Total financial variance is ₹{summary['total_leakage']:,.2f} "
                f"(₹{summary['underpaid_sum']:,.2f} underpaid + ₹{summary['overpaid_sum']:,.2f} overpaid)."
            )

        gemini_text = _call_gemini_if_configured(q, {"intent": intent, "metrics": metrics, "records": records[:5]})
        answer = gemini_text or fallback_answer
        mode = "gemini+sql" if gemini_text else "sql-engine"

        # Dynamic suggested follow-ups grounded in real DB items
        sample_underpaid = (
            latest_active_audit_query(db)
            .filter(AuditResult.status == "UNDERPAID")
            .order_by(func.abs(AuditResult.difference).desc())
            .first()
        )
        sample_overpaid = (
            latest_active_audit_query(db)
            .filter(AuditResult.status == "OVERPAID")
            .order_by(func.abs(AuditResult.difference).desc())
            .first()
        )
        suggestions = [
            f"Why was {sample_underpaid.content_id} underpaid?" if sample_underpaid else "Show top underpaid contracts",
            f"Check {sample_overpaid.contract_id} details" if sample_overpaid else "Show top overpaid contracts",
            "Which studio has the highest leakage?",
            "Summarize all compliance violations",
        ]

        return {
            "answer": answer,
            "mode": mode,
            "intent": intent,
            "metrics": metrics,
            "records": records,
            "suggested_questions": suggestions,
        }
