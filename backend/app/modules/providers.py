from typing import Protocol

import httpx


class AuctionProvider(Protocol):
    def lots(self) -> list[dict]: ...


class SampleAuction:
    def lots(self):
        return [
            dict(title="clean", vin="1HGCM82633A004352", label="Honda Accord",
                 purchase=310000, resale=590000, repairs=45000, simulated=True),
            dict(title="salvage", vin="5YJ3E1EA7KF317000", label="Tesla Model 3",
                 purchase=780000, resale=1590000, repairs=420000, simulated=True),
        ]


def decode(vin):
    response = httpx.get(
        f"https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{vin}",
        params={"format": "json"}, timeout=6,
    )
    response.raise_for_status()
    item = response.json()["Results"][0]
    specs = {
        "Trim": "Trim", "Series": "Series", "Engine": "EngineModel",
        "Displacement (L)": "DisplacementL", "Cylinders": "EngineCylinders",
        "Power (hp)": "EngineHP", "Transmission": "TransmissionStyle",
        "Speeds": "TransmissionSpeeds", "Drivetrain": "DriveType",
        "Fuel": "FuelTypePrimary", "Body": "BodyClass", "Doors": "Doors",
        "Assembly country": "PlantCountry", "Assembly city": "PlantCity",
    }
    year, make, model = (item.get(k) for k in ("ModelYear", "Make", "Model"))
    campaigns = None
    if year and make and model:
        try:
            recalls = httpx.get("https://api.nhtsa.gov/recalls/recallsByVehicle",
                params={"modelYear":year, "make":make, "model":model}, timeout=6)
            recalls.raise_for_status()
            campaigns = [{"id": c["NHTSACampaignNumber"], "component": c["Component"],
                          "summary": c["Summary"], "remedy": c.get("Remedy")}
                         for c in recalls.json()["results"]]
        except (httpx.HTTPError, KeyError, ValueError, TypeError):
            pass
    return dict(source="NHTSA vPIC", year=year, make=make, model=model,
                specs={label: item.get(key) or None for label, key in specs.items()},
                recalls=campaigns,
                warning=item.get("ErrorText") if item.get("ErrorCode") != "0" else None)


class HistoryProvider(Protocol):
    def lookup(self, vin: str) -> str: ...


class SampleHistory:
    def lookup(self, vin):
        return {
            "1HGCM82633A004352": "Simulated history: two owners, service records incomplete.",
            "5YJ3E1EA7KF317000": "Simulated history: collision loss, airbag status unknown.",
        }.get(vin, "No sample history available.")
