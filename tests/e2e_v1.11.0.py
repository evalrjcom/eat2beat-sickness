#!/usr/bin/env python3
"""e2e_v1.11.0.py — Eat2Beat Sickness v1.11.0 browser end-to-end checks.

Run:  python3 -m http.server 8765 &   (from the repo root)
      python3 tests/e2e_v1.11.0.py [base_url]
Needs: pip install playwright && playwright install chromium
Open Food Facts is mocked with page.route, so no real network calls are made.
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/'
VERSION = '1.11.0'
fails = []

def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond:
        fails.append(msg)

OFF_PRODUCT = {'status': 1, 'product': {'product_name': 'Test Hummus', 'brands': 'Acme',
               'ingredients_text': 'Cooked chickpeas, tahini, extra virgin olive oil, garlic, lemon juice, salt, soy lecithin'}}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        off_calls = []
        async def off(route):
            off_calls.append(route.request.url)
            await route.fulfill(status=200, content_type='application/json', body=json.dumps(OFF_PRODUCT),
                                headers={'access-control-allow-origin': '*'})
        await pg.route('https://world.openfoodfacts.org/**', off)
        # Pin the clock to 16:00 so the "missing today" nudge (default 15:00) shows.
        await pg.add_init_script("""(() => { const R = Date, fixed = new R(); fixed.setHours(16, 0, 0, 0);
          const off = fixed.getTime() - R.now();
          class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
          window.Date = D; })();""")

        await pg.goto(BASE + '#today', wait_until='networkidle')
        check((await pg.inner_text('#app-version')) == 'v' + VERSION, 'version badge')

        # --- Nudge + quick add
        nudge = pg.locator('.nudge')
        check(await nudge.count() == 1, 'missing-today nudge shown after nudge hour')
        await nudge.locator('.quick-add').first.click()
        check(await pg.locator('.meal.has').count() == 1, 'quick add logs a food')

        # --- Fast picker: rows are reused, recent section appears next time
        await pg.locator('.meal').nth(0).locator('.btn.primary').click()
        await pg.wait_for_selector('#sheet[open]')
        n_rows = await pg.locator('#sheet .food-row').count()
        handle = await pg.locator('#sheet .food-row').nth(3).element_handle()
        await pg.locator('#sheet .food-row').nth(3).click()
        same = await pg.evaluate('(el) => el.isConnected && el.classList.contains("selected")', handle)
        check(same, 'picker toggles row in place (no rebuild)')
        await pg.fill('#sheet input[type=search]', 'blueb')
        await pg.wait_for_timeout(100)
        check(await pg.locator('#sheet .list[role=list] .food-row').count() == 1, 'picker search filters')
        await pg.locator('#sheet .list[role=list] .food-row').first.click()
        await pg.locator('#sheet .sticky-bottom .btn').click()
        await pg.wait_for_function('!document.getElementById("sheet").open')
        await pg.locator('.meal').nth(1).locator('.btn.primary').click()
        await pg.wait_for_selector('#sheet[open]')
        check(await pg.locator('#sheet .pick-sec h3', has_text='Recent').count() == 1, 'recent foods section')
        check(n_rows >= 169, f'picker lists all foods ({n_rows})')
        await pg.keyboard.press('Escape')
        await pg.wait_for_function('!document.getElementById("sheet").open')

        # --- Finish my day
        await pg.locator('.plan-btn').click()
        await pg.locator('.plan .btn.primary').click()
        check('complete' in (await pg.get_attribute('.score', 'class')), 'finish-my-day completes 5x5x5')
        check(await pg.locator('.variety').count() == 1, 'weekly variety card')

        # --- Template from a meal
        await pg.locator('.meal').nth(0).locator('button[aria-label^="Save as template"]').click()
        await pg.fill('#sheet input.search', 'My breakfast')
        await pg.keyboard.press('Enter')
        await pg.wait_for_function('!document.getElementById("sheet").open')

        # --- Plan tab: week, grocery, templates, recipes
        await pg.goto(BASE + '#plan')
        await pg.locator('.card .btn.primary').first.click()
        check(await pg.locator('.day-plan').count() == 7, 'week plan has 7 days')
        await pg.locator('.segmented button').nth(1).click()
        aisles = await pg.locator('.stack > .card h3').all_inner_texts()
        check(len(aisles) >= 4, f'grocery grouped by aisle ({len(aisles)} groups)')
        await pg.locator('.check-row input').first.check()
        await pg.fill('input[placeholder="Add an item"]', 'Paper towels')
        await pg.keyboard.press('Enter')
        check(await pg.locator('.extra-row').count() == 1, 'grocery extra item added')
        await pg.locator('.segmented button').nth(2).click()
        check(await pg.locator('h3', has_text='My breakfast').count() == 1, 'template listed')
        await pg.locator('.segmented button').nth(3).click()
        n_rec = await pg.locator('.recipe-card').count()
        check(n_rec >= 20, f'recipe matcher lists recipes ({n_rec})')
        await pg.locator('.recipe-card').first.click()
        await pg.wait_for_selector('#sheet[open]')
        check(await pg.locator('#sheet ol li').count() >= 2, 'recipe sheet shows steps')
        await pg.keyboard.press('Escape')

        # --- Prevent: family history -> focus + weekly summary
        await pg.goto(BASE + '#prevent')
        await pg.locator('.chip.ill').first.click()
        check(await pg.locator('.risk-row').count() == 1, 'risk summary for family-history condition')
        check(await pg.locator('.ill-card.focus').count() >= 1, 'family history auto-sets focus')

        # --- More: household, insights, report, reminders
        await pg.goto(BASE + '#more')
        check(await pg.locator('.heatmap .hm-cell.l5').count() >= 1, 'heatmap marks a full day')
        await pg.locator('button', has_text='Add person').click()
        await pg.fill('#sheet input.search', 'Sam')
        await pg.keyboard.press('Enter')
        await pg.wait_for_function('!document.getElementById("sheet").open')
        check(await pg.is_visible('#profile-btn'), 'profile switcher appears with 2 people')
        await pg.goto(BASE + '#today')
        check(await pg.locator('.meal.has').count() == 0, 'new profile has its own empty log')
        await pg.click('#profile-btn')
        await pg.locator('#sheet .row').first.click()
        await pg.wait_for_function('!document.getElementById("sheet").open')
        n_has = await pg.locator('.meal.has').count()
        check(n_has >= 3, f'switching back restores log ({n_has} meals, active={await pg.evaluate("JSON.parse(localStorage.getItem(\'e2b.v2\')).active")}, title={await pg.inner_text("#view-title")})')
        await pg.goto(BASE + '#more')
        async with pg.expect_download() as dl:
            await pg.locator('button', has_text='Add 5 daily reminders').click()
        ics = open(await (await dl.value).path(), encoding='utf-8').read()
        check(await pg.locator('#cal-stale').count() == 0, 'prompt clears once the current schedule is saved')
        check(ics.count('BEGIN:VEVENT') == 5 and 'RRULE:FREQ=DAILY' in ics and 'BEGIN:VALARM' in ics, 'ICS has 5 daily alarms')
        async with pg.expect_download() as dl:
            await pg.locator('button', has_text='Download').click()
        rep = open(await (await dl.value).path(), encoding='utf-8').read()
        check('<script' not in rep and 'Coverage by defense system' in rep, 'doctor report HTML is static and complete')
        async with pg.expect_download() as dl:
            await pg.locator('button', has_text='Export backup').click()
        bk = json.load(open(await (await dl.value).path(), encoding='utf-8'))
        check(bk['store']['schema'] == 2 and len(bk['store']['order']) == 2, 'backup contains household store')

        # --- Scanner: pasted label + mocked barcode lookup
        await pg.goto(BASE + '#foods')
        await pg.locator('.scan-btn').click()
        await pg.fill('#sheet textarea', 'Ingredients: rolled oats, walnuts, dried blueberries, cinnamon, sunflower lecithin')
        await pg.locator('#sheet button', has_text='Match foods').click()
        names = await pg.locator('#sheet .scan-results .row-title').all_inner_texts()
        check(len(names) == 4, f'label matcher found oats/walnuts/blueberries/cinnamon ({names})')
        await pg.fill('#sheet input[inputmode=numeric]', '3017620422003')
        await pg.locator('#sheet button', has_text='Look up').click()
        await pg.wait_for_selector('#sheet .scan-results h3:has-text("Test Hummus")')
        names = await pg.locator('#sheet .scan-results .row-title').all_inner_texts()
        check(len(off_calls) == 1 and 'fields=' in off_calls[0], 'barcode lookup hits Open Food Facts once')
        check(not any('Soy' in n for n in names) and len(names) >= 4, f'barcode ingredients matched, lecithin ignored ({names})')
        await pg.locator('#sheet button', has_text='Add selected').click()

        # --- [v1.3.0] Fasting schedule (clock pinned at 16:00)
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'lunch')
        await pg.wait_for_selector('#fast-start')
        check(await pg.input_value('#fast-start') == '12:30', 'lunch mode defaults to a 12:30 first meal')
        check('12:30' in await pg.inner_text('.fast-preview') and '20:30' in await pg.inner_text('.fast-preview'), 'fasting preview shows the window')
        async with pg.expect_download() as dl:
            await pg.locator('button', has_text='Add 5 daily reminders').click()
        ics2 = open(await (await dl.value).path(), encoding='utf-8').read()
        check('UID:eat2beat-fast-close@' in ics2 and 'UID:eat2beat-fast-b@' not in ics2 and ics2.count('BEGIN:VEVENT') == 4,
              'fasting ICS: 3 shifted meals + window-close, breakfast dropped')
        async with pg.expect_download() as dl:
            await pg.locator('button', has_text='Download').click()
        rep2 = open(await (await dl.value).path(), encoding='utf-8').read()
        check('Delayed lunch' in rep2 and '12:30' in rep2, 'doctor report lists the fasting schedule')
        await pg.goto(BASE + '#today')
        await pg.wait_for_selector('.card.fasting')
        check('open until 20:30' in await pg.inner_text('.card.fasting .fast-line'), 'Today shows the open eating window')
        check(await pg.locator('.meal.skipped').count() == 2, 'breakfast + morning snack greyed as skipped')
        check((await pg.locator('.m-occ strong').inner_text()).endswith('/3'), 'meals meter targets 3 on a fasting day')
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'off')
        await pg.wait_for_function('!document.getElementById("fast-start")')
        await pg.goto(BASE + '#today')
        check(await pg.locator('.card.fasting').count() == 0 and await pg.locator('.meal.skipped').count() == 0, 'turning fasting off restores 5 meals')

        # --- [v1.3.1] Editing a past day must not swap its stored fasting rule; stale week plans are flagged
        await pg.goto(BASE + '#more')
        await pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); const p = s.profiles[s.active];
          const d = new Date(); d.setDate(d.getDate() - 1);
          const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
          p.log[k] = { b: [], s1: [], l: ['salmon'], s2: ['walnuts'], d: ['broccoli', 'blueberries', 'oats'], need: 3 };
          p.fast = { mode: 'off', start: '10:00', hours: 8, days: [0,1,2,3,4,5,6] }; p.week = null;
          localStorage.setItem('e2b.v2', JSON.stringify(s)); window.__k = k; }""")
        await pg.goto(BASE + '#today')
        await pg.reload(wait_until='networkidle')
        await pg.locator('.date-nav .icon-btn').first.click()
        await pg.locator('.meal-head .btn.primary').first.click()
        await pg.wait_for_selector('#sheet .food-row')
        await pg.locator('#sheet .food-row').first.click()
        await pg.keyboard.press('Escape')
        await pg.wait_for_function('!document.getElementById("sheet").open')
        need = await pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); return Object.values(s.profiles[s.active].log).filter(d => d.need === 3).length; }")
        check(need >= 1, 'editing a past day keeps its stored 3-meal rule')
        await pg.goto(BASE + '#plan')
        await pg.locator('button', has_text='Plan the next 7 days').click()
        await pg.wait_for_selector('.day-plan')
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'lunch')
        await pg.goto(BASE + '#plan')
        check(await pg.locator('.card.nudge', has_text='different fasting schedule').count() == 1, 'week plan flagged after the schedule changes')
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'off')

        # --- [v1.4.0] Water & tea, window streak, weekly summary
        await pg.goto(BASE + '#today')
        await pg.locator('.date-label').click()  # earlier checks left the view on yesterday (in-memory only)
        await pg.locator('.fluids button[aria-label="Add one Water"]').click()
        await pg.locator('.fluids button[aria-label="Add one Water"]').click()
        await pg.locator('.fluids button[aria-label="Add one Tea"]').click()
        await pg.locator('.fluids button[aria-label="Remove one Tea"]').click()
        water = await pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); const l = s.profiles[s.active].log; return Object.values(l).map(d => (d.water || 0) + '/' + (d.tea || 0)); }")
        check('2/0' in water, f'water counter persists, tea back to 0 ({water})')
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_selector('.fluids .stepper strong')  # boot renders after the data fetch
        check((await pg.locator('.fluids .stepper strong').first.inner_text()) == '2', 'water count survives reload')
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'lunch')
        await pg.goto(BASE + '#today')
        await pg.wait_for_selector('.window-streak')
        check('Window streak' in await pg.inner_text('.window-streak'), 'window streak shown on a fasting day')
        await pg.locator('.window-streak button', has_text='ate outside my window').click()
        check(await pg.locator('.window-streak button', has_text='tap to undo').count() == 1, 'outside-window mark toggles')
        await pg.locator('.window-streak button', has_text='tap to undo').click()
        await pg.goto(BASE + '#more')
        await pg.wait_for_selector('.card.summary')
        check('Weekly summary' in await pg.inner_text('.card.summary'), 'weekly summary under More')
        check(await pg.locator('.card.summary', has_text='Weakest system').count() >= 1 or await pg.locator('.card.summary', has_text='Complete 5').count() == 1, 'summary lists coverage')
        if await pg.locator('.card.summary button', has_text='Add to grocery list').count():
            await pg.locator('.card.summary button', has_text='Add to grocery list').click()
            extras = await pg.evaluate("() => JSON.parse(localStorage.getItem('e2b.v2')).shared.grocery.extra.length")
            check(extras >= 1, 'summary suggestions land on the grocery list')
        await pg.select_option('#fast-mode', 'off')

        # --- [v1.4.1] Backup reminder and partial fluid refresh
        await pg.goto(BASE + '#today')
        await pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); const p = s.profiles[s.active];
          for (let n = 1; n <= 6; n++) { const d = new Date(); d.setDate(d.getDate() - 20 - n);
            const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
            p.log[k] = { b: ['blueberries'], s1: [], l: [], s2: [], d: [] }; }
          s.settings.backup = { last: null, snooze: null }; localStorage.setItem('e2b.v2', JSON.stringify(s)); }""")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_selector('.card.nudge:has-text("Back up your data")')
        check(True, 'backup reminder shows with data and no backup')
        await pg.locator('.card.nudge button', has_text='Remind me in 14 days').click()
        check(await pg.locator('.card.nudge:has-text("Back up your data")').count() == 0, 'snooze hides the reminder')
        await pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); s.settings.backup.snooze = null; localStorage.setItem('e2b.v2', JSON.stringify(s)); }")
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_selector('.card.nudge:has-text("Back up your data")')
        async with pg.expect_download() as dl:
            await pg.locator('.card.nudge button', has_text='Export backup').click()
        bk2 = json.load(open(await (await dl.value).path(), encoding='utf-8'))
        check(bk2['store']['settings']['backup']['last'] is not None, 'exported file records its own backup date')
        check(await pg.locator('.card.nudge:has-text("Back up your data")').count() == 0, 'export clears the reminder')
        await pg.goto(BASE + '#more')
        check('Last backup:' in await pg.inner_text('#main'), 'More shows the last backup date')
        await pg.goto(BASE + '#today')
        await pg.locator('.date-label').click()
        await pg.locator('.fluids button[aria-label="Add one Tea"]').focus()
        await pg.keyboard.press('Enter')
        check(await pg.evaluate("() => document.activeElement && document.activeElement.getAttribute('aria-label')") == 'Add one Tea', 'focus stays on the stepper button after a tap')
        await pg.keyboard.press('Enter')
        await pg.locator('.fluids button[aria-label="Remove one Tea"]').click(); await pg.locator('.fluids button[aria-label="Remove one Tea"]').click()

        # --- [v1.5.0] Ramp-up
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'breakfast')
        await pg.wait_for_selector('#ramp-on')
        await pg.locator('#ramp-on').check()
        await pg.wait_for_selector('.fasting-ramp')
        check('Ramp-up week 1 of 2' in await pg.inner_text('#fasting-card .fasting-ramp'), 'ramp-up status shown after enabling')
        await pg.select_option('#ramp-weeks', '3')
        check('week 1 of 3' in await pg.inner_text('#fasting-card .fasting-ramp'), 'ramp length changes')
        await pg.goto(BASE + '#today')
        await pg.locator('.date-label').click()
        await pg.wait_for_selector('.card.fasting .fasting-ramp')
        check('12 h window' in await pg.inner_text('.card.fasting .fasting-ramp'), 'Today shows the wider first-week window')
        check('22:00' in await pg.inner_text('.card.fasting'), 'window ends at 22:00 in week 1')
        await pg.goto(BASE + '#more')
        await pg.locator('#ramp-on').uncheck()
        await pg.wait_for_function('!document.querySelector("#fasting-card .fasting-ramp")')
        await pg.select_option('#fast-mode', 'off')

        # --- [v1.6.0] Fasting overlay on the month calendar
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'lunch')
        await pg.wait_for_selector('.heatmap')
        check(await pg.locator('.hm-cell.fk').count() + await pg.locator('.hm-cell.fm').count() >= 1, 'month calendar marks fasting days')
        check('Fasting windows kept this month' in await pg.inner_text('.card:has(.heatmap)'), 'month summary of kept windows')
        label = await pg.locator('.hm-cell.fk, .hm-cell.fm').first.get_attribute('aria-label')
        check('window' in label, 'overlay is also in the accessible name')
        await pg.select_option('#fast-mode', 'off')
        check(await pg.locator('.hm-cell.fk, .hm-cell.fm').count() == 0, 'overlay disappears when fasting is off')

        # --- [v1.7.0] Per-day windows + updated calendar prompt
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'lunch')
        check(await pg.locator('.fast-glance').count() == 0, 'no week summary until a day is customised')
        await pg.locator('#fasting-card summary').click()
        await pg.select_option('#ov-start-6', '14:00')
        await pg.wait_for_selector('.fast-glance')
        glance = await pg.inner_text('.fast-glance')
        check('14:00' in glance and '12:30' in glance, 'week summary shows the custom and default windows')
        # An earlier step saved a calendar file under a different schedule, so the prompt is already (correctly) showing.
        check(await pg.locator('#cal-stale').count() == 1, 'prompt shows when the saved file no longer matches the schedule')
        async with pg.expect_download() as dl:
            await pg.locator('button', has_text='Add 5 daily reminders').click()
        ics = open(await (await dl.value).path(), encoding='utf-8').read()
        check(await pg.locator('#cal-stale').count() == 0, 'prompt clears once the current schedule is saved')
        check('eat2beat-fast-close-g2@' in ics and 'eat2beat-fast-close@' in ics, 'calendar file has a second event set for the custom day')
        await pg.select_option('#ov-hours-6', '7')
        await pg.wait_for_selector('#cal-stale')
        check('delete the old Eat2Beat events' in await pg.inner_text('#cal-stale'), 'schedule change offers an updated calendar file')
        async with pg.expect_download():
            await pg.locator('#cal-stale button').click()
        check(await pg.locator('#cal-stale').count() == 0, 'prompt clears after saving the new file')
        await pg.select_option('#ov-start-6', '')
        await pg.select_option('#ov-hours-6', '')
        check(await pg.locator('.fast-glance').count() == 0, 'clearing the custom day removes the summary')
        await pg.select_option('#fast-mode', 'off')

        # --- [v1.8.0] Share a schedule by link
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'off')
        await pg.goto(BASE + '#plan=p1.l.1230.8.1234560.6:1400:-')
        await pg.wait_for_selector('#import-use')
        txt = await pg.inner_text('#sheet')
        check('Sat 14:00' in txt and 'no food log' in txt, 'import sheet shows the schedule and what the link carries')
        check('plan=' not in pg.url, 'token is removed from the address bar')
        await pg.locator('#sheet button', has_text='Cancel').click()
        await pg.wait_for_selector('#sheet', state='hidden')  # let the sheet's history.back() settle first
        check(await pg.input_value('#fast-mode') == 'off', 'cancel changes nothing')
        await pg.goto(BASE + '#plan=p1.l.1230.8.1234560.6:1400:-')
        await pg.wait_for_selector('#import-use'); await pg.click('#import-use')
        await pg.wait_for_selector('#share-plan')
        check(await pg.input_value('#fast-mode') == 'lunch', 'confirming applies the schedule')
        check(await pg.input_value('#ov-start-6') == '14:00', 'per-day window came across')
        await pg.goto(BASE + '#plan=p1.l.9999.8.1')
        await pg.wait_for_selector('.toast, #toast', state='attached')
        check(await pg.locator('#import-use').count() == 0, 'invalid link opens no import sheet')
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'off')

        # --- [v1.8.1] A late dialog 'close' event must not wipe a sheet that was opened after the previous one closed
        await pg.goto(BASE + '#plan=p1.l.1230.8.1234560')
        await pg.wait_for_selector('#import-use')
        await pg.evaluate("document.getElementById('sheet').dispatchEvent(new Event('close'))")  # what the queued event looks like
        await pg.wait_for_timeout(100)
        check(await pg.locator('#import-use').count() == 1, 'stale close event leaves the open sheet intact')
        await pg.locator('#sheet button', has_text='Cancel').click()
        await pg.wait_for_selector('#sheet', state='hidden')

        # --- [v1.9.0] QR code for the shared schedule
        await pg.goto(BASE + '#more')
        await pg.select_option('#fast-mode', 'lunch')
        await pg.click('#show-qr')
        await pg.wait_for_selector('svg.qr')
        vb = (await pg.get_attribute('svg.qr', 'viewBox')).split()
        n = int(vb[2])
        check(vb[0] == '0' and (n - 8 - 17) % 4 == 0 and 21 <= n - 8 <= 57, 'QR viewBox is a valid version size plus quiet zone')
        d = await pg.get_attribute('svg.qr path', 'd')
        check(d.startswith('M') and d.count('M') > 200, 'QR path has module data')
        check(await pg.get_attribute('svg.qr', 'aria-label') is not None and 'QR code' in await pg.get_attribute('svg.qr', 'aria-label'), 'QR has an accessible name')
        check(await pg.evaluate("getComputedStyle(document.querySelector('svg.qr')).backgroundColor") != '', 'QR rendered')
        await pg.locator('#sheet button', has_text='Done').click()
        await pg.wait_for_selector('#sheet', state='hidden')
        await pg.select_option('#fast-mode', 'off')
        check(await pg.locator('#show-qr').count() == 0, 'QR button only while a schedule is set')

        # --- Language switch
        await pg.goto(BASE + '#more')
        await pg.locator('select[aria-label="Language"]').select_option('es')
        await pg.wait_for_function('document.documentElement.lang === "es" && document.querySelector(".view")')
        await pg.goto(BASE + '#today')
        check((await pg.inner_text('.tabbar')).find('Alimentos') != -1, 'Spanish UI')
        await pg.goto(BASE + '#prevent')
        check(await pg.locator('.ill-name', has_text='Cáncer').count() == 1, 'Spanish illness names')
        await pg.goto(BASE + '#more')
        await pg.locator('select[aria-label="Idioma"]').select_option('zh')
        await pg.wait_for_function('document.documentElement.lang === "zh-CN" && document.querySelector(".view")')
        await pg.goto(BASE + '#foods')
        await pg.fill('input[type=search]', '西兰花')
        await pg.wait_for_timeout(150)
        check(await pg.locator('.food-row', has_text='西兰花').count() >= 1, 'Chinese UI + CJK search')
        check(await pg.evaluate('document.documentElement.lang') == 'zh-CN', 'html lang follows locale')

        check(not errs, 'no console/page errors ' + ('' if not errs else str(errs[:5])))
        # --- [v1.10.0] Storage warning and unreadable-data recovery (fresh contexts so nothing else is disturbed)
        ctx2 = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', accept_downloads=True)
        p2 = await ctx2.new_page()
        await p2.add_init_script("""(() => { const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) { if (window.__failSave && k === 'e2b.v2') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; })();""")
        await p2.goto(BASE + '#more', wait_until='networkidle')
        check(await p2.locator('#storage-warn').count() == 0, 'no storage warning while saving works')
        await p2.evaluate("window.__failSave = true")
        await p2.select_option('#fast-mode', 'lunch')
        await p2.wait_for_selector('#storage-warn')
        check('backup' in (await p2.inner_text('#storage-warn')).lower(), 'storage warning stays on screen and offers a backup')
        await p2.evaluate("window.__failSave = false")
        await p2.select_option('#fast-mode', 'off')
        check(await p2.locator('#storage-warn').count() == 0, 'warning clears once saving works again')
        await p2.evaluate("localStorage.setItem('e2b.v2', '{broken json')")
        await p2.reload(wait_until='networkidle')
        await p2.wait_for_selector('#recovery-card')
        async with p2.expect_download() as dl:
            await p2.click('#recovery-download')
        check(open(await (await dl.value).path(), encoding='utf-8').read() == '{broken json', 'the unreadable copy downloads unchanged')
        await p2.reload(wait_until='networkidle')
        check(await p2.locator('#recovery-card').count() == 1, 'recovery card persists across reloads until dismissed')
        await p2.click('#recovery-dismiss')
        check(await p2.locator('#recovery-card').count() == 0 and await p2.evaluate("localStorage.getItem('e2b.v2.corrupt')") is None, 'dismissing removes the copy')
        await ctx2.close()

        # --- [v1.10.0] Heatmap numbers are readable in both colour schemes (computed styles, real browser)
        def lin(v): return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
        def lum(c): return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
        def parse(s):
            nums = [float(x) for x in __import__('re').findall(r'[\d.]+', s.split('/')[0])]
            return [n / 255 for n in nums[:3]] if s.startswith('rgb') else nums[:3]
        for scheme in ('light', 'dark'):
            c3 = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', color_scheme=scheme)
            p3 = await c3.new_page()
            await p3.goto(BASE + '#more', wait_until='networkidle')
            await p3.wait_for_selector('.heatmap')
            styles = await p3.evaluate("""() => [1, 2, 3, 4, 5].map((n) => { const b = document.createElement('button'); b.className = 'hm-cell l' + n;
              document.querySelector('.heatmap').append(b); const s = getComputedStyle(b); const r = [s.color, s.backgroundColor]; b.remove(); return r; })""")
            for n, (fg, bg) in enumerate(styles, 1):
                a, d = lum(parse(fg)), lum(parse(bg))
                ratio = (max(a, d) + .05) / (min(a, d) + .05)
                check(ratio >= 4.5, f'{scheme}: heatmap level {n} number contrast {ratio:.2f}:1')
            await c3.close()

        # --- [v1.10.1] Midnight rollover: an app left open must switch to the new day without interaction
        c4 = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        p4 = await c4.new_page()
        await p4.clock.install(time='2026-12-15T23:57:00')
        await p4.goto(BASE + '#today', wait_until='networkidle')
        await p4.evaluate("""() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); const p = s.profiles[s.active];
          p.log['2026-12-15'] = {b:['blueberries'],s1:[],l:['salmon'],s2:[],d:['broccoli']}; localStorage.setItem('e2b.v2', JSON.stringify(s)); }""")
        await p4.reload(wait_until='networkidle')
        view = "document.querySelector('.view').innerText"
        check('almon' in await p4.evaluate(view), 'rollover: before midnight the logged salmon is shown')
        await p4.clock.run_for(6 * 60 * 1000)
        check('almon' not in await p4.evaluate(view), 'rollover: after midnight the new (empty) day is shown with no interaction')
        await c4.close()

        # --- [v1.10.1] Barcode lookup: a slow older reply must not overwrite a newer one
        c5 = await b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        p5 = await c5.new_page()
        async def off(route):
            if '4006381333933' in route.request.url:
                await asyncio.sleep(3)
                await route.fulfill(status=200, content_type='application/json', body='{"status":1,"product":{"product_name":"OLDSLOW","ingredients_text":"salmon"}}')
            else:
                await route.fulfill(status=200, content_type='application/json', body='{"status":1,"product":{"product_name":"NEWFAST","ingredients_text":"walnuts"}}')
        await p5.route('**/world.openfoodfacts.org/**', off)
        await p5.goto(BASE + '#foods', wait_until='networkidle')
        await p5.locator('.scan-btn').click()
        box = p5.locator('#sheet input[inputmode="numeric"]').first
        check(await box.count() > 0, 'lookup: barcode input present')
        await box.fill('4006381333933'); await p5.locator('#sheet .toolbar .btn').first.click()
        await p5.wait_for_timeout(2300)
        await box.fill('5449000000996'); await p5.locator('#sheet .toolbar .btn').first.click()
        await p5.wait_for_timeout(4500)
        txt = await p5.evaluate("document.querySelector('#sheet').innerText")
        check('NEWFAST' in txt and 'OLDSLOW' not in txt, 'lookup: stale slow response does not overwrite the newer result')
        await c5.close()

        # --- [v1.11.0] Progress ring: decorative, shows % / check; no horizontal overflow at 320px
        for w in (320, 390):
            c6 = await b.new_context(viewport={'width': w, 'height': 700}, service_workers='block')
            p6 = await c6.new_page()
            await p6.goto(BASE + '#today', wait_until='networkidle')
            check(await p6.locator('.score .ring[aria-hidden="true"] .ring-text').text_content() == '0%', f'ring: 0% on an empty day ({w}px)')
            ov = await p6.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(ov <= 0, f'no horizontal overflow on Today at {w}px')
            await p6.evaluate("""() => { const s = JSON.parse(localStorage.getItem('e2b.v2')); const p = s.profiles[s.active];
              const d = new Date(); const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
              p.log[k] = {b:['blueberries'],s1:['walnuts'],l:['salmon'],s2:['dark-chocolate'],d:['broccoli']}; localStorage.setItem('e2b.v2', JSON.stringify(s)); }""")
            await p6.reload(wait_until='networkidle')
            check(await p6.locator('.score .ring-text').text_content() == '✓', f'ring: check mark on a complete day ({w}px)')
            await c6.close()

        await b.close()
    print(f"\n{'ALL PASSED' if not fails else str(len(fails)) + ' FAILED'}")
    sys.exit(1 if fails else 0)

asyncio.run(main())
