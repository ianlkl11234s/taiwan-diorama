"""Retry a uniform wall view without hiding objects or changing the frozen model."""
import argparse
from unittest.mock import patch
import compare

def capture(browser,site,current):
    # Reuse the pinned capture flow and its safeguards. Only replace a camera
    # pair if the original PNG fails the frozen view's blank-image check.
    open_lab,save=compare.open_lab,compare.save
    page=None

    def keep_page(browser):
        nonlocal page
        page,errors=open_lab(browser)
        return page,errors

    def recover(folder,label,view,hashes):
        original=view['pose']
        a,_,_,x,y,z=original
        attempts=[]
        alternatives=[[a,7,2.2,x,y,z-.18],[a,36,11,x,y,z],[a+45,48,15,x,y,z],[a,68,30,x,y,z]]
        while True:
            try:
                result=save(folder,label,view,hashes)
                if attempts:
                    result['retry']={'rejected':attempts,'selected':view['pose']}
                    print(site['name'],label,result['retry'],flush=True)
                return result
            except ValueError as error:
                if not (label.startswith('wall-') and alternatives and
                        str(error).startswith('Blank or wrong size ')):
                    raise
                attempts.append(view['pose'])
                view=page.evaluate('p=>'+compare.VIEW+'.__reliefShot("detail",p)',alternatives.pop(0))

    with patch.object(compare,'open_lab',keep_page), patch.object(compare,'save',recover):
        compare.capture(browser,site,current)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--frames',required=True)
    args=parser.parse_args()
    keys=args.frames.split(',')
    if not all(len(k)==4 and k[0]=='f' and k[1:].isdigit() for k in keys):
        parser.error('Ordinary frame IDs only')
    current=compare.version()
    with compare.sync_playwright() as pw:
        browser=compare.session(pw)
        for site in compare.sites(keys):
            if not compare.valid(compare.OUT/site['name'],compare.tag(site,current)):
                capture(browser,site,current)
        browser.close()
