"""Offline acceptance checks. Install Playwright and Chromium or use BROWSER_CHANNEL=chrome."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
    for width, name in [(1360, "dist/index.html"), (390, "metro-islands.html")]:
        page = browser.new_page(viewport={"width": width, "height": 844}, offline=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
        page.set_default_timeout(6000)
        url = (root / name).as_uri()
        page.goto(url)
        ev = page.evaluate

        def click(label):
            page.get_by_role("button", name=label, exact=True).first.click()

        def fits():
            assert ev("document.documentElement.scrollWidth<=innerWidth && (!modal.open || modal.scrollWidth<=modal.clientWidth+2)")

        fits()
        before = ev("JSON.stringify(g)")
        click("试算两条线")
        fits()
        with page.expect_download() as event:
            click("导出匿名线路图纸")
        ev("Islands.open()")
        with page.expect_file_chooser() as picker:
            click("导入线路图纸")
        picker.value.set_files(event.value.path())
        click("载入联审")
        assert ev("JSON.stringify(g)") == before
        click("整批审批")
        click("批准 2 条开工")
        assert ev("g.jobs.length===2 && g.cash<3600 && Islands.score(g.city).stars===0")
        click("推进 15 月")
        click("开始结算")
        page.wait_for_function("!busy && g.built.length===2 && modal.open")
        assert "首月运营" in ev("modal.innerText")
        assert ev("Islands.score(g.city).stars") == 2
        click("继续规划")
        assert ev("pack.length===2 && modal.open")
        page.reload()
        assert ev("g.built.length===2 && g.month===15 && !loadError")
        page.goto(url+"?play=junction")
        assert ev("relayMode && Relay.measure().isolated===375")
        page.goto(url)
        assert ev("!relayMode && g.built.length===2")
        assert not errors, errors
        print("PASS", width, name)
        page.context.close()
    browser.close()
