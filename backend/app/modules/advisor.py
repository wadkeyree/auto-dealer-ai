from app.modules.valuation import value_market


def assess(data, results, provider):
    expected = results["expected"]
    downside = results["conservative"]["profit"]
    ceiling = expected["risk_bid"]
    benchmarks = []
    warnings = []
    if provider:
        benchmarks.append(("MarketCheck retail prediction", provider["price"]))
    if data.market:
        quote = value_market(data.market)
        if data.market.title != data.title or data.market.vehicle != data.description.strip():
            warnings.append("Comparison details no longer match this vehicle.")
        elif quote["median"] is None:
            warnings.append("Too few current comparisons. Refresh the listings.")
        else:
            benchmarks.append(("Dealer " + data.market.basis + " median", quote["median"]))
            if quote["wide_spread"]:
                warnings.append("Wide price spread. Verify trim, condition and mileage differences.")
            if data.market.basis == "asking":
                warnings.append("Asking prices may exceed actual sale prices.")
    if not benchmarks:
        warnings.append("No current market benchmark. Verify resale before committing.")
    if data.source == "sample":
        warnings.append("Simulated lot. Do not rely on these inputs for a purchase.")
    if data.title == "salvage":
        warnings.append("Verify rebuild costs and title eligibility before comparing resale prices.")

    comparisons = [
        dict(label=label, price=price, gap=data.resale-price,
             benchmark_profit=price-expected["break_even"])
        for label, price in benchmarks
    ]
    above = any(row["gap"] > 0 for row in comparisons)
    if ceiling is None:
        outcome = "No bid meets the targets with this reserve"
    elif data.purchase > ceiling:
        outcome = "Renegotiate the price"
    elif above:
        outcome = "Revisit the resale estimate"
    elif downside < 0 or warnings or not expected["repair_total"]:
        outcome = "Verify the risks before proceeding"
    else:
        outcome = "Meets targets under the entered assumptions"
    return dict(outcome=outcome, net=expected["profit"], downside=downside,
                ceiling=ceiling, headroom=None if ceiling is None else ceiling-data.purchase,
                comparisons=comparisons, warnings=warnings, above_market=above)
