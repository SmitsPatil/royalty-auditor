from sqlalchemy.orm import Session
from sqlalchemy import String, cast, func, or_
from app.models.schema import Contract, Log, Payment, AuditResult
from app.helpers import utc_now_iso

class AuditService:

    async def run_audit(self, db: Session, selected_agents=None, filters=None):
        trace = []
        
        def add_trace(agent, message, data=None):
            trace.append({"agent": agent, "message": message, "data": data, "timestamp": utc_now_iso()})

        # 1. Planner Agent
        add_trace("PlannerAgent", "Starting royalty audit pipeline", {"filters": filters})

        # 2. Contract Reader Agent
        contracts_query = db.query(Contract).filter(Contract.is_deleted == 0)
        
        # Handle flexible filters
        if filters:
            if filters.get("content_id"):
                contracts_query = contracts_query.filter(Contract.content_id == filters["content_id"])
            if filters.get("contract_id"):
                c_ids = filters["contract_id"]
                if isinstance(c_ids, str):
                    contracts_query = contracts_query.filter(Contract.contract_id == c_ids)
                elif isinstance(c_ids, list):
                    contracts_query = contracts_query.filter(Contract.contract_id.in_(c_ids))
        
        contracts = contracts_query.all()
        add_trace("ContractReaderAgent", f"Loaded {len(contracts)} active contracts", [c.contract_id for c in contracts])

        # Only persist AuditResult rows on full runs or when ReporterAgent executes
        should_persist = (selected_agents is None) or ("ReporterAgent" in selected_agents)
        if should_persist:
            if not filters:
                db.query(AuditResult).delete()
                db.commit()
            elif contracts:
                db.query(AuditResult).filter(
                    AuditResult.contract_id.in_([c.contract_id for c in contracts])
                ).delete(synchronize_session=False)
                db.commit()

        summary = {
            "total_contracts": len(contracts),
            "violations_count": 0,
            "leakage_sum": 0.0,
            "overpaid_sum": 0.0,
            "total_leakage": 0.0,
            "ok_count": 0,
            "good_total": 0,
            "error_total": 0,
            "good_contracts": [],
            "error_contracts": [],
            "anomalies": [],
            "timestamp": utc_now_iso(),
        }

        for contract in contracts:
            # Match logs linked by contract_id, or unlinked logs matching content_id
            log_match = or_(
                Log.contract_id == contract.contract_id,
                (or_(Log.contract_id.is_(None), Log.contract_id == "")) & (Log.content_id == contract.content_id),
            )

            # 3. Usage Agent
            usage_query = db.query(func.sum(Log.plays)).filter(log_match)
            
            # Territory filtering
            allowed_territories = None
            if contract.territory and contract.territory not in ["Unknown", "Global", "*"]:
                allowed_territories = [t.strip().upper() for t in contract.territory.split(",") if t.strip()]
                if allowed_territories:
                    usage_query = usage_query.filter(func.upper(Log.country).in_(allowed_territories))
            
            # Date range filtering (compare YYYY-MM-DD prefix so logs on end_date are included)
            log_day = func.substr(cast(Log.timestamp, String), 1, 10)
            start_day = contract.start_date[:10] if contract.start_date and contract.start_date != "Unknown" else None
            end_day = contract.end_date[:10] if contract.end_date and contract.end_date != "Unknown" else None
            if start_day:
                usage_query = usage_query.filter(log_day >= start_day)
            if end_day:
                usage_query = usage_query.filter(log_day <= end_day)

            total_plays = usage_query.scalar() or 0
            add_trace("UsageAgent", f"Calculated usage for {contract.contract_id}", {"plays": total_plays})

            # 4. Royalty Calculation Agent
            expected_royalty = 0.0
            if total_plays > 0:
                if (contract.tier_threshold or 0) > 0 and total_plays > contract.tier_threshold:
                    base_plays = contract.tier_threshold
                    tier_plays = total_plays - base_plays
                    expected_royalty = (base_plays * (contract.rate_per_play or 0)) + (tier_plays * (contract.tier_rate or 0))
                else:
                    expected_royalty = total_plays * (contract.rate_per_play or 0)
            
            add_trace("RoyaltyAgent", f"Calculated expected royalty for {contract.contract_id}", {"expected": round(expected_royalty, 2)})

            # 5. Ledger Agent
            paid_amount = round(
                db.query(func.sum(Payment.amount_paid)).filter(Payment.contract_id == contract.contract_id).scalar() or 0.0,
                2,
            )
            add_trace("LedgerAgent", f"Retrieved payment records for {contract.contract_id}", {"paid": paid_amount})

            # 6. Audit & Violation Agents
            expected_royalty = round(expected_royalty, 2)
            difference = round(paid_amount - expected_royalty, 2)
            status = "OK"
            violations = []

            if expected_royalty > 0 and paid_amount == 0:
                status = "UNDERPAID"
                violations.append(f"Missing payment detected: ₹{expected_royalty}")
                summary["leakage_sum"] += expected_royalty
            elif difference < -0.01:
                status = "UNDERPAID"
                violations.append(f"Underpayment detected: ₹{abs(difference)}")
                summary["leakage_sum"] += abs(difference)
            elif difference > 0.01:
                status = "OVERPAID"
                violations.append(f"Overpayment detected: ₹{difference}")
                summary["overpaid_sum"] += difference
            else:
                summary["ok_count"] += 1

            # Check for territory mismatch in logs (Violation Agent)
            if allowed_territories:
                illegal_plays = db.query(Log).filter(log_match, func.upper(Log.country).notin_(allowed_territories)).count()
                if illegal_plays > 0:
                    violations.append(f"Territory mismatch: {illegal_plays} logs outside {contract.territory}")

            # Check for expired / out-of-window plays (Violation Agent)
            if start_day or end_day:
                date_conditions = []
                if start_day:
                    date_conditions.append(log_day < start_day)
                if end_day:
                    date_conditions.append(log_day > end_day)
                out_of_window = db.query(Log).filter(log_match, or_(*date_conditions)).count()
                if out_of_window > 0:
                    violations.append(f"Expiry violation: {out_of_window} logs outside contract dates")

            add_trace("AuditAgent", f"Audit completed for {contract.contract_id}", {"status": status, "diff": difference})
            if violations:
                summary["violations_count"] += len(violations)
                add_trace("ViolationAgent", f"Detected {len(violations)} violations", {"details": violations})

            # Good vs Problem tracking
            contract_item = {
                "contract_id": contract.contract_id,
                "content_id": contract.content_id,
                "studio": contract.studio,
                "total_plays": int(total_plays),
                "expected": expected_royalty,
                "paid": paid_amount,
                "difference": difference,
                "status": status,
                "violations": violations,
            }
            if status != "OK" or violations:
                summary["error_total"] += 1
                summary["error_contracts"].append({**contract_item, "violations_count": len(violations)})
                summary["anomalies"].append({
                    "contract_id": contract.contract_id,
                    "content_id": contract.content_id,
                    "status": status,
                    "difference": difference,
                    "violations": len(violations)
                })
            else:
                summary["good_total"] += 1
                if len(summary["good_contracts"]) < 200:
                    summary["good_contracts"].append(contract_item)

            # 7. Reporter Agent (Save Result)
            if should_persist:
                res = AuditResult(
                    contract_id=contract.contract_id,
                    content_id=contract.content_id,
                    studio=contract.studio,
                    expected=expected_royalty,
                    paid=paid_amount,
                    difference=difference,
                    status=status,
                    violations="|".join(violations),
                    total_plays=total_plays,
                    timestamp=utc_now_iso()
                )
                db.add(res)
            add_trace("ReporterAgent", f"Saved audit report for {contract.contract_id}" if should_persist else f"Prepared audit report for {contract.contract_id}")

        # Final Success Rate & Totals
        summary["leakage_sum"] = round(summary["leakage_sum"], 2)
        summary["overpaid_sum"] = round(summary["overpaid_sum"], 2)
        summary["total_leakage"] = round(summary["leakage_sum"] + summary["overpaid_sum"], 2)
        summary["success_rate"] = round((summary["ok_count"] / summary["total_contracts"]) * 100, 1) if summary["total_contracts"] > 0 else 100
        summary["error_contracts"] = sorted(
            summary["error_contracts"], key=lambda x: (abs(x["difference"]), len(x["violations"])), reverse=True
        )[:200]
        summary["anomalies"] = sorted(summary["anomalies"], key=lambda x: abs(x["difference"]), reverse=True)[:5]

        if should_persist:
            db.commit()
        
        # Filter trace by selected agents if requested
        if selected_agents:
            trace = [t for t in trace if t["agent"] in selected_agents]

        return {"status": "success", "trace": trace, "summary": summary}
