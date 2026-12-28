from test_inventory import unit,pytestmark


def test_compare_upload(unit):
    c,path,_=unit
    url=path.split("/inventory")[0]+"/opportunities"
    header="vin,description,title,purchase,auction_fees,transport,repairs,other,selling,resale,target_profit,reserve\n"
    first='1HGCM82633A004352,"Car, first",clean,10000,500,150,2000,50,100,15000,1000,500'
    second="5YJ3E1EA7KF317000,Second,salvage,9000,200,200,1000,50,100,15000,1000,500"
    def post(rows):
        return c.post(url,json=dict(content=header+rows))
    assert post(first+"\n"+first).status_code==422
    assert post(first.replace("2000","")).status_code==422
    results=post(first+"\n"+second).json()
    assert results[0]["inputs"]["description"]=="Second"
    assert results[1]["buffered"]==-30000
    assert results[1]["expected"]==220000
