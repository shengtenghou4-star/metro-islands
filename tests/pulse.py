"""Exercise the online build at its official origin, intercepting every request."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'))
    p=b.new_page(viewport={'width':390,'height':844})
    events=[]
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    origin='https://shengtenghou4-star.github.io'
    def handle(route):
        req=route.request
        if req.url==origin+'/metro-islands/':
            return route.fulfill(path=root/'metro-islands.html',content_type='text/html')
        if req.url.endswith('/pulse'):
            assert 'referer' not in req.headers and 'cookie' not in req.headers
            events.append(json.loads(req.post_data))
            return route.fulfill(status=204,headers={'Access-Control-Allow-Origin':origin})
        route.abort()
    p.route('**/*',handle)
    p.clock.install(time='2026-07-01T15:59:35Z')
    p.goto(origin+'/metro-islands/')
    p.wait_for_timeout(250)
    ev=p.evaluate
    def click(label):
        p.get_by_role('button',name=label,exact=True).first.click(timeout=3500)
        p.wait_for_timeout(150)
    assert not events
    click('了解')
    click('自愿参与')
    assert len(events)>0 and events[-1][3:]==[1,0]
    first=events[-1][1]
    p.reload()
    p.wait_for_timeout(250)
    assert events[-1][1]==first
    ev("()=>{Islands.start();batchCommit();modal.close();return tick(15)}")
    p.wait_for_timeout(250)
    assert events[-1][4]==1
    p.clock.fast_forward(30000)
    p.wait_for_timeout(200)
    assert events[-1][3:]==[2,0] and first!=events[-1][1]
    ev("Pulse.choose(false)")
    p.wait_for_timeout(200)
    n=len(events)
    p.reload()
    p.clock.fast_forward(75000)
    assert len(events)==n and not errors,errors
    print('PASS opt-in, reload, first opening, date rollover, opt-out')
    b.close()
