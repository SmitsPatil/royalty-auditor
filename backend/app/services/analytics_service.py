from sqlalchemy.orm import Session
from sqlalchemy import String, cast, func
from app.models.schema import AuditResult, Contract
from app.helpers import latest_active_audit_query
from datetime import datetime, timedelta


class AnalyticsService:

    async def get_summary(self, db: Session, category: str = None):
        """
        Aggregate audit results for active contracts (latest result per contract),
        honoring optional category drill-down filtering across all KPIs and charts.
        """
        # 1. Total active contracts (filtered by category when selected)
        contracts_query = db.query(Contract).filter(Contract.is_deleted == 0)
        if category:
            contracts_query = contracts_query.filter(Contract.content_id.ilike(f"{category}%"))
        total_contracts = contracts_query.count()

        # Latest active audit results subquery
        latest_ids_sub = (
            db.query(
                AuditResult.contract_id,
                func.max(AuditResult.id).label("latest_id"),
            )
            .group_by(AuditResult.contract_id)
            .subquery()
        )

        def active_latest_base():
            q = (
                db.query(AuditResult)
                .join(latest_ids_sub, AuditResult.id == latest_ids_sub.c.latest_id)
                .join(Contract, AuditResult.contract_id == Contract.contract_id)
                .filter(Contract.is_deleted == 0)
            )
            if category:
                q = q.filter(AuditResult.content_id.ilike(f"{category}%"))
            return q

        # Status breakdown
        status_stats = (
            active_latest_base()
            .with_entities(
                AuditResult.status,
                func.count(AuditResult.id).label("count"),
                func.sum(func.abs(AuditResult.difference)).label("sum_diff"),
            )
            .group_by(AuditResult.status)
            .all()
        )

        stats_map = {s.status: {"count": s.count, "sum_diff": float(s.sum_diff or 0)} for s in status_stats}

        clean_count = stats_map.get("OK", {}).get("count", 0)
        overpaid_count = stats_map.get("OVERPAID", {}).get("count", 0)
        underpaid_count = stats_map.get("UNDERPAID", {}).get("count", 0)

        overpaid_sum = stats_map.get("OVERPAID", {}).get("sum_diff", 0.0)
        underpaid_sum = stats_map.get("UNDERPAID", {}).get("sum_diff", 0.0)

        total_leakage = overpaid_sum + underpaid_sum
        audited_count = clean_count + overpaid_count + underpaid_count
        compliance_score = round((clean_count / audited_count) * 100, 1) if audited_count > 0 else 0.0

        # 2. Studio Analysis (Focus on leakage/underpaid)
        studio_stats = (
            active_latest_base()
            .filter(AuditResult.status == "UNDERPAID")
            .with_entities(
                AuditResult.studio,
                func.sum(func.abs(AuditResult.difference)).label("leakage"),
            )
            .group_by(AuditResult.studio)
            .all()
        )
        by_studio = {s.studio or "Unknown": round(float(s.leakage or 0), 2) for s in studio_stats}

        # 3. Content Analysis (Top 10 impact)
        content_stats = (
            active_latest_base()
            .with_entities(
                AuditResult.content_id,
                func.sum(func.abs(AuditResult.difference)).label("impact"),
            )
            .group_by(AuditResult.content_id)
            .order_by(func.sum(func.abs(AuditResult.difference)).desc())
            .limit(10)
            .all()
        )
        by_content = {c.content_id: round(float(c.impact or 0), 2) for c in content_stats}

        # 4. Regional Heatmap (Top 4)
        region_stats = (
            active_latest_base()
            .with_entities(
                Contract.territory,
                func.sum(func.abs(AuditResult.difference)).label("impact"),
            )
            .group_by(Contract.territory)
            .order_by(func.sum(func.abs(AuditResult.difference)).desc())
            .limit(4)
            .all()
        )
        by_region = {r.territory or "Global": round(float(r.impact or 0), 2) for r in region_stats}

        # 5. Violation Distribution across latest active results
        latest_rows = latest_active_audit_query(db, category=category).all()
        violations = {
            "territory": 0,
            "expiry": 0,
            "overpayment": 0,
            "underpayment": 0,
            "missing_payment": 0,
        }
        for row in latest_rows:
            v_text = (row.violations or "").lower()
            if "territory" in v_text:
                violations["territory"] += 1
            if "expiry" in v_text:
                violations["expiry"] += 1
            if "overpayment" in v_text:
                violations["overpayment"] += 1
            if "underpayment" in v_text:
                violations["underpayment"] += 1
            if "missing" in v_text:
                violations["missing_payment"] += 1

        # 6. Trend Analysis (Last 7 Days)
        now = datetime.now()
        start_date = (now - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)
        day_expr = func.substr(cast(AuditResult.timestamp, String), 1, 10)
        trend_stats = (
            active_latest_base()
            .filter(cast(AuditResult.timestamp, String) >= start_date.strftime("%Y-%m-%d"))
            .with_entities(
                day_expr.label("day"),
                func.sum(func.abs(AuditResult.difference)).label("daily_sum"),
            )
            .group_by(day_expr)
            .all()
        )

        trend_map = {}
        for t in trend_stats:
            if not t.day:
                continue
            try:
                label = datetime.strptime(t.day, "%Y-%m-%d").strftime("%d %b")
                trend_map[label] = float(t.daily_sum or 0)
            except ValueError:
                continue

        trend_labels = []
        trend_values = []
        for i in range(6, -1, -1):
            d = (now - timedelta(days=i)).strftime("%d %b")
            trend_labels.append(d)
            trend_values.append(round(trend_map.get(d, 0), 2))

        # 7. Category Metrics (always across all active contracts so category legend remains clickable)
        all_active_rows = latest_active_audit_query(db).all()
        category_metrics = {}
        for r in all_active_rows:
            cid = r.content_id or ""
            cat_name = "Global"
            if "_" in cid:
                cat_name = cid.split("_")[0]
            elif " " in cid:
                cat_name = cid.split(" ")[0]

            if cat_name not in category_metrics:
                category_metrics[cat_name] = {"count": 0, "leakage": 0.0, "violations": 0}

            category_metrics[cat_name]["count"] += 1
            category_metrics[cat_name]["leakage"] += abs(float(r.difference or 0))
            if (r.violations or "").strip():
                category_metrics[cat_name]["violations"] += 1

        return {
            "total_leakage": round(total_leakage, 2),
            "underpaid_sum": round(underpaid_sum, 2),
            "overpaid_sum": round(overpaid_sum, 2),
            "underpaid": underpaid_count,
            "overpaid": overpaid_count,
            "clean": clean_count,
            "total_count": total_contracts,
            "audited_count": audited_count,
            "compliance_score": compliance_score,
            "violations": violations,
            "by_studio": by_studio,
            "by_content": by_content,
            "by_region": by_region,
            "category_metrics": category_metrics,
            "trend": {
                "labels": trend_labels,
                "values": trend_values,
            },
        }
