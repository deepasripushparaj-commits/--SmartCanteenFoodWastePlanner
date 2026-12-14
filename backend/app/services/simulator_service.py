import math
from typing import Any, Dict, List, Optional
from scipy.stats import norm
from ..db import db_cursor


def compute_expected_costs(
    prep_qty: int,
    mean_demand: float,
    std_demand: float,
    prep_cost_per_unit: float,
    selling_price_per_unit: float,
    shortage_penalty_factor: float = 1.0,
) -> Dict[str, float]:
    """Calculate expected waste, lost sales (scaled by shortage penalty), and net profit."""
    q = max(0.0, float(prep_qty))
    mu = max(0.0, float(mean_demand))
    sigma = max(0.5, float(std_demand))
    penalty = max(0.25, float(shortage_penalty_factor))

    z = (q - mu) / sigma
    cdf = float(norm.cdf(z))
    pdf = float(norm.pdf(z))

    expected_waste_units = max(0.0, (q - mu) * cdf + sigma * pdf)
    expected_lost_units = max(0.0, (mu - q) * (1.0 - cdf) + sigma * pdf)
    expected_sold_units = max(0.0, mu - expected_lost_units)

    margin_per_unit = max(0.0, selling_price_per_unit - prep_cost_per_unit)
    effective_shortage_unit_cost = margin_per_unit * penalty
    expected_waste_cost = round(expected_waste_units * prep_cost_per_unit, 2)
    expected_lost_margin_cost = round(expected_lost_units * effective_shortage_unit_cost, 2)
    expected_lost_revenue_cost = round(expected_lost_units * selling_price_per_unit, 2)
    total_risk_cost = round(expected_waste_cost + expected_lost_margin_cost, 2)
    expected_revenue = round(expected_sold_units * selling_price_per_unit, 2)
    total_prep_cost = round(q * prep_cost_per_unit, 2)
    expected_net_profit = round(expected_revenue - total_prep_cost, 2)

    return {
        "prep_qty": int(round(q)),
        "expected_sold_units": round(expected_sold_units, 1),
        "expected_waste_units": round(expected_waste_units, 1),
        "expected_lost_sales_units": round(expected_lost_units, 1),
        "expected_waste_cost": expected_waste_cost,
        "expected_lost_margin_cost": expected_lost_margin_cost,
        "expected_lost_revenue_cost": expected_lost_revenue_cost,
        "total_risk_cost": total_risk_cost,
        "expected_revenue": expected_revenue,
        "total_prep_cost": total_prep_cost,
        "expected_net_profit": expected_net_profit,
        "stock_out_probability_pct": round((1.0 - cdf) * 100.0, 1),
    }


def simulate_preparation_policies(
    prediction_date: Optional[str] = None,
    custom_multiplier_pct: float = 100.0,
    shortage_penalty_factor: float = 1.0,
    custom_item_qty_overrides: Optional[Dict[str, int]] = None,
) -> Dict[str, Any]:
    """Compare Conservative, Balanced ML, Aggressive, Baseline, and Custom policies."""
    custom_item_qty_overrides = custom_item_qty_overrides or {}
    penalty = max(0.5, min(3.0, float(shortage_penalty_factor)))

    with db_cursor() as cursor:
        if prediction_date:
            cursor.execute(
                """
                SELECT dp.*, fi.item_code, fi.name AS item_name, fi.category, fi.unit,
                       fi.shelf_life_hours, fi.is_perishable,
                       CAST(fi.prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
                       CAST(fi.selling_price_per_unit AS DOUBLE) AS selling_price_per_unit
                FROM demand_predictions dp
                JOIN food_items fi ON fi.id = dp.food_item_id
                WHERE dp.prediction_date = %s
                ORDER BY dp.meal_session ASC, fi.item_code ASC
                """,
                (prediction_date,),
            )
        else:
            cursor.execute(
                """
                SELECT dp.*, fi.item_code, fi.name AS item_name, fi.category, fi.unit,
                       fi.shelf_life_hours, fi.is_perishable,
                       CAST(fi.prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
                       CAST(fi.selling_price_per_unit AS DOUBLE) AS selling_price_per_unit
                FROM demand_predictions dp
                JOIN food_items fi ON fi.id = dp.food_item_id
                WHERE dp.prediction_date = (SELECT MAX(prediction_date) FROM demand_predictions)
                ORDER BY dp.meal_session ASC, fi.item_code ASC
                """
            )
        rows = cursor.fetchall()

    assumptions = {
        "time_horizon": "Single upcoming canteen meal session / service day",
        "overage_cost_basis": "Unit preparation cost (prep_cost_per_unit)",
        "shortage_cost_basis": f"Unit profit margin × {penalty:.2f}x shortage penalty factor",
        "shortage_penalty_factor": round(penalty, 2),
        "food_safety_constraint": "Perishable items (<=4h shelf life) cap safety buffer at +25% to protect food safety (NFR-01).",
    }

    if not rows:
        return {
            "prediction_date": prediction_date,
            "policies": [],
            "item_simulations": [],
            "assumptions": assumptions,
            "message": "No saved predictions found. Run Demand Forecasting first.",
        }

    resolved_date = str(rows[0]["prediction_date"])
    # Balanced ML target service level adapts dynamically to shortage_penalty_factor (AT-03)
    balanced_sl = min(0.96, max(0.68, 0.78 + 0.07 * penalty))
    balanced_z = float(norm.ppf(balanced_sl))

    policy_defs = [
        ("baseline", "Baseline (Moving Avg)", None),
        ("conservative", "Conservative (75% SL)", 0.6745),
        ("balanced", f"Balanced ML ({round(balanced_sl * 100)}% SL)", balanced_z),
        ("aggressive", "Aggressive (95% SL)", 1.6449),
        ("custom", f"Custom Policy ({round(custom_multiplier_pct)}%)", "custom"),
    ]

    policy_totals: Dict[str, Dict[str, Any]] = {
        key: {
            "policy_key": key,
            "policy_label": label,
            "total_prep_qty": 0,
            "expected_waste_units": 0.0,
            "expected_lost_sales_units": 0.0,
            "expected_waste_cost": 0.0,
            "expected_lost_margin_cost": 0.0,
            "expected_lost_revenue_cost": 0.0,
            "total_risk_cost": 0.0,
            "expected_net_profit": 0.0,
        }
        for key, label, _ in policy_defs
    }

    item_simulations: List[Dict[str, Any]] = []
    for r in rows:
        mu = float(r["predicted_demand_qty"])
        sigma = float(r["uncertainty_std"])
        baseline = float(r["baseline_predicted_qty"] or mu)
        prep_cost = float(r["prep_cost_per_unit"])
        sell_price = float(r["selling_price_per_unit"])
        shelf_life = int(r.get("shelf_life_hours") or 6)
        is_perishable = bool(r.get("is_perishable", True))
        slot_key = f"{r['item_code']}|{r['meal_session']}"

        item_policies = {}
        for key, _, z_val in policy_defs:
            if z_val is None:
                q = int(round(baseline))
            elif z_val == "custom":
                if slot_key in custom_item_qty_overrides:
                    q = int(custom_item_qty_overrides[slot_key])
                else:
                    q = int(math.ceil(mu * (float(custom_multiplier_pct) / 100.0)))
            else:
                buf = z_val * sigma
                if is_perishable and shelf_life <= 4 and key != "aggressive":
                    buf = min(buf, mu * 0.25)
                q = int(math.ceil(max(0.0, mu + buf)))

            res = compute_expected_costs(
                q, mu, sigma, prep_cost, sell_price, shortage_penalty_factor=penalty
            )
            item_policies[key] = res

            tot = policy_totals[key]
            tot["total_prep_qty"] += res["prep_qty"]
            tot["expected_waste_units"] = round(tot["expected_waste_units"] + res["expected_waste_units"], 1)
            tot["expected_lost_sales_units"] = round(
                tot["expected_lost_sales_units"] + res["expected_lost_sales_units"], 1
            )
            tot["expected_waste_cost"] = round(tot["expected_waste_cost"] + res["expected_waste_cost"], 2)
            tot["expected_lost_margin_cost"] = round(
                tot["expected_lost_margin_cost"] + res["expected_lost_margin_cost"], 2
            )
            tot["expected_lost_revenue_cost"] = round(
                tot["expected_lost_revenue_cost"] + res["expected_lost_revenue_cost"], 2
            )
            tot["total_risk_cost"] = round(tot["total_risk_cost"] + res["total_risk_cost"], 2)
            tot["expected_net_profit"] = round(tot["expected_net_profit"] + res["expected_net_profit"], 2)

        item_simulations.append(
            {
                "prediction_id": r["id"],
                "food_item_id": r["food_item_id"],
                "item_code": r["item_code"],
                "item_name": r["item_name"],
                "category": r["category"],
                "meal_session": r["meal_session"],
                "predicted_demand_qty": mu,
                "uncertainty_std": sigma,
                "baseline_predicted_qty": baseline,
                "policies": item_policies,
            }
        )

    return {
        "prediction_date": resolved_date,
        "policies": list(policy_totals.values()),
        "item_simulations": item_simulations,
        "assumptions": assumptions,
    }
