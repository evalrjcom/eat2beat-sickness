/*!
 * eat2beat-i18n_v1.10.0.js — Eat2Beat Sickness UI strings (v1.10.0)
 * [v1.2.0] New. English is built in; Spanish/Chinese UI strings and food/illness
 * translations live in data/i18n_<lang>_v1.10.0.json and are fetched on demand.
 * Lookup order: active locale → English → the key itself (never throws).
 * {name} placeholders are filled from a vars object; values are inserted as
 * text by the UI (textContent), so translations cannot inject markup.
 */
(function (root) {
  'use strict';

  const EN = {
    // Chrome
    skip: 'Skip to content', close: 'Close', tabToday: 'Today', tabFoods: 'Foods', tabPlan: 'Plan', tabPrevent: 'Prevent', tabMore: 'More',
    today: 'Today', yesterday: 'Yesterday', tomorrow: 'Tomorrow', plan: 'Plan', preventTitle: 'Prevent illness', moreTitle: 'More',
    profile: 'Profile', updated: 'Updated to the latest version.', installed: 'Installed — find Eat2Beat on your home screen.',
    loadFailed: 'Couldn’t load the food list', loadFailedBody: 'Check your connection and try again. Once loaded, the app works offline.', retry: 'Retry',
    saveFailed: 'Couldn’t save — storage is full or blocked. Export a backup from More.',
    // Common
    add: 'Add', save: 'Save', cancel: 'Cancel', done: 'Done', delete: 'Delete', rename: 'Rename', remove: 'Remove', clear: 'Clear', dismiss: 'Dismiss',
    shuffle: 'Shuffle', copied: 'Copied to clipboard', copyFailed: 'Couldn’t copy — select the text manually.', noMatch: 'No foods match.',
    foods: 'Foods', defenseSystems: 'Defense systems', mealsSnacks: 'Meals & snacks', supports: 'Supports', favorite: 'Favorite',
    nFoods: '{n} foods', nSystems: '{n}/5 systems', nDays: '{n} days', minutes: '{n} min', streakDays: '{n}-day streak',
    // Today
    prevDay: 'Previous day', nextDay: 'Next day', jumpToday: 'Jump to today',
    your555: 'Your 5x5x5', complete555: '5x5x5 complete!', planDay: 'Plan my day', finishDay: 'Finish my day',
    suggestedDay: 'Suggested', tunedFor: 'Tuned for', favsPreferred: 'Favorites are preferred.', addToDay: 'Add to my day',
    planAdded: 'Plan added to your day', dayAlreadyComplete: 'This day already covers all five systems.',
    nothingLogged: 'Nothing logged yet.', addFoodTo: 'Add food to {occ}', saveAsTemplate: 'Save as template',
    goalLine: 'Goal: 5 foods that cover all 5 defense systems, eaten across 5 meals and snacks.',
    weeklyVariety: 'Weekly variety', varietyLine: '{plants} different plant foods (of {foods} foods) in the last 7 days. Aim for {target}.',
    nudgeTitle: 'Missing today', nudgeQuick: 'Quick add to {occ}:', mealFull: 'That meal is full.',
    // Picker
    searchFoods: 'Search foods', recent: 'Recent', allFoods: 'All foods', stillMissing: 'Still missing', allSystemsCovered: 'All five systems covered',
    pickerTip: 'Tap foods to select them.', templates: 'Templates',
    // Food / illness / system detail
    favAdd: 'Add to favorites', favRemove: 'Favorite', systemsSupported: 'Defense systems supported', caution: 'Caution',
    guardsAgainst: 'Helps guard against', addTo: 'Add to {day}', grandSlam: 'Grand slam', grandSlamTip: 'Supports 4–5 defense systems',
    systemsInvolved: 'Defense systems involved', keyFoods: 'Key foods', moreFoods: 'More helpful foods', beyondPlate: 'Beyond the plate',
    addFocus: 'Add to my focus', inFocus: 'In my focus', inFamily: 'In my family history',
    illDisclaimer: 'Food supports — but never replaces — screening, treatment and your clinician’s advice.',
    tooHot: 'When overactive', tooWeak: 'When weakened', linkedIllnesses: 'Linked illnesses', browseSystemFoods: 'Browse {n} {name} foods',
    // Foods tab
    searchN: 'Search {n} foods', category: 'Category', allCategories: 'All categories', sort: 'Sort', sortAZ: 'A–Z', sortSystems: 'Most systems',
    foodCount: '{n} of {total} foods', foodsTip: 'Dots show which of the 5 defense systems a food supports.',
    // Scanner
    scanTitle: 'Scan a barcode or label', barcode: 'Barcode', startCamera: 'Scan with camera', stopCamera: 'Stop camera', photoBarcode: 'Photo of barcode',
    barcodeDigits: 'Barcode digits', lookUp: 'Look up', noDetector: 'Live scanning isn’t supported in this browser (e.g. iPhone Safari) — type the barcode digits or paste the ingredient list below.',
    offPrivacy: 'Only the barcode number is sent to Open Food Facts. Ingredient lists are matched on your device.',
    pasteLabel: 'Paste an ingredient list', pastePlaceholder: 'e.g. Ingredients: water, cooked chickpeas, tahini, olive oil, garlic, lemon juice…',
    matchLabel: 'Match foods', labelResults: 'From the label', matchedN: '{n} Eat2Beat foods found — untick any you didn’t eat.',
    noFoodsMatched: 'No Eat2Beat foods recognised.', addSelected: 'Add selected', badBarcode: 'Enter an 8–14 digit barcode.',
    slowDown: 'One lookup every 2 seconds, please.', lookingUp: 'Looking up {code}…', productNotFound: 'Product not found in Open Food Facts. Try pasting the ingredient list.',
    unknownProduct: 'Unknown product', noIngredients: 'No ingredient list on file for this product.', lookupFailed: 'Lookup failed. Try again or paste the ingredients.',
    offline: 'You’re offline. Paste the ingredient list instead.', cameraFailed: 'Couldn’t start the camera. Check permissions.', noBarcodeInPhoto: 'No barcode found in that photo.',
    meal: 'Meal', loggedN: 'Logged {n} foods',
    // Plan tab
    week: 'Week', grocery: 'Grocery', recipes: 'Recipes', planWeekTitle: 'Plan the week',
    planWeekIntro: 'Get 7 days of 5x5x5 meals that rotate foods for variety and lean on your favorites and focus conditions.',
    planNext7: 'Plan the next 7 days', weekPlanned: 'Week planned', weekOf: 'Week of {date}', replanWeek: 'Re-plan', groceryList: 'Grocery list',
    confirmClearWeek: 'Clear this week’s plan?', logThisDay: 'Log this day',
    groceryFor: 'Grocery list for', household: 'Household', extras: 'Extra items', addItem: 'Add an item', listFull: 'The list is full.',
    groceryEmpty: 'Plan a week to build your grocery list, grouped by aisle.', shareList: 'Share list', clearChecked: 'Clear checked',
    templatesIntro: 'Save meals you eat often, then log them in one tap.', newTemplate: 'New template', nameTemplate: 'Name this template',
    templateName: 'Template name', templateSaved: 'Saved “{name}”', templateLogged: '“{name}”: {n} foods logged', templatesFull: 'Template limit reached.',
    templateMax: 'Up to {n} foods per template.', noTemplates: 'No templates yet.', confirmDeleteTemplate: 'Delete “{name}”?', logTo: 'Log to {day}:',
    recipesIntro: 'Simple recipes that cover 3 or more defense systems.', anyMeal: 'Any meal', withFavorites: 'Uses my favorites',
    noRecipesFav: 'No recipes use your favorites yet — tap ♡ on foods you like.', ingredients: 'Ingredients', steps: 'Steps',
    recipeNote: 'Use pantry basics (salt, pepper, water, stock) as needed. Check allergies and cautions on each food.',
    // Prevent tab
    riskProfile: 'My risk profile', riskIntro: 'Tap conditions that run in your family. They become automatic focus areas: plans favor the foods that guard against them, and you get a weekly summary below.',
    thisWeek: 'Last 7 days', riskDays: 'Logged {n}/7 days', riskKey: 'Key foods eaten: {n}/{total}', tryKey: 'Try',
    conditions: 'Preventable conditions', framework: 'The 5x5x5 framework',
    fw1: '5 defense systems: angiogenesis, regeneration, microbiome, DNA protection and immunity.',
    fw2: '5 foods a day that support them — aim to cover all five systems.', fw3: '5 eating opportunities: breakfast, lunch, dinner and two snacks.',
    fwNote: 'Based on Dr. William W. Li’s book “Eat to Beat Disease” (2019). Prose here is an original summary.',
    // More tab
    householdIntro: 'Each person has their own log, favorites and risk profile. Templates and the grocery list are shared.',
    addPerson: 'Add person', profileName: 'Name', switchedTo: 'Switched to {name}', manageHousehold: 'Manage household',
    confirmDeleteProfile: 'Delete {name} and all of their logs?',
    insights: 'Insights', currentStreak: 'Current streak', bestStreak: 'Best streak', completeDays: 'Complete days',
    prevMonth: 'Previous month', nextMonth: 'Next month', heatmap: 'Systems covered per day,', legendLess: 'Less', legendMore: 'More',
    coverageMonth: 'Days each system was covered (this month)',
    doctorReport: 'Report for your doctor', reportIntro: 'A one-page summary of your eating pattern. Print it or save it as a PDF from the print dialog.',
    range: 'Range', lastNDays: 'Last {n} days', printPdf: 'Print / save PDF', downloadReport: 'Download', printFailed: 'Printing isn’t available here — use Download.',
    reportTitle: 'Eat2Beat — eating pattern summary', reportFor: '{name} · {from} – {to}', reportGenerated: 'Generated {date}',
    summary: 'Summary', daysLogged: 'Days logged', avgSystems: 'Average defense systems per logged day', distinctFoods: 'Distinct foods eaten',
    coverageBySystem: 'Coverage by defense system', ofLoggedDays: 'of logged days', healthFocus: 'Health focus', familyHistory: 'Family history',
    focusAreas: 'Focus areas', topFoods: 'Most frequent foods', cautionExposure: 'Foods with cautions', noCautions: 'None logged.',
    reportDisclaimer: 'Self-reported food log from the Eat2Beat app, based on Dr. William W. Li’s 5x5x5 framework. Educational only; not a diagnosis or medical advice.',
    reminders: 'Reminders', remindersIntro: 'For dependable daily reminders, add them to your calendar. In-app alerts only fire while the app is open or recently used.',
    addCalendar: 'Add 5 daily reminders to my calendar', inAppReminders: 'In-app reminders', nudgeAfter: '“Missing today” nudge after',
    reminderTitle: 'Time for {occ}', reminderBody: 'Log a defense-boosting food in Eat2Beat.', notifBlocked: 'Notifications are blocked — reminders will show inside the app.',
    language: 'Language',
    installTitle: 'Install the app', installApp: 'Install Eat2Beat', installHow: 'iPhone: tap Share → Add to Home Screen. Android: browser menu → Install app.',
    yourData: 'Your data', dataIntro: 'Everything stays on this device. Export a backup to move it to another phone.',
    storageOff: 'Storage is blocked (private mode?) — changes won’t be kept.', exportBackup: 'Export backup', importBackup: 'Import backup',
    eraseAll: 'Erase everything', confirmErase: 'Erase all people, logs, templates and settings on this device?', erased: 'All data erased',
    backupSaved: 'Backup saved', fileTooLarge: 'That file is too large.', readFailed: 'Couldn’t read the file.', badBackup: 'That isn’t an Eat2Beat backup.',
    confirmImport: 'Replace everything here with this backup ({people} people, {days} logged days)?', restored: 'Backup restored',
    about: 'About', aboutLine: '{foods} foods, {ills} preventable conditions and {recipes} recipes, organized by Dr. William Li’s 5x5x5 framework.',
    notAffiliated: 'Independent educational app; not affiliated with Dr. Li or his publishers.',
    medicalDisclaimer: 'Not medical advice. Talk to your clinician before changing your diet, especially if you are pregnant, take medicines or have a health condition.',
    // [v1.3.0] Fasting schedule
    fasting: 'Fasting schedule',
    fastingIntro: 'Delay breakfast or lunch and eat within a daily window (time-restricted eating). The goal stays 5 foods across 5 defense systems — just over fewer meals.',
    fastMode: 'Schedule',
    fastOff: 'Off',
    fastBreakfast: 'Delayed breakfast',
    fastLunch: 'Delayed lunch',
    fastFirstMeal: 'First meal at',
    fastWindow: 'Eating window',
    fastHoursN: '{n} h',
    fastDays: 'Fasting days',
    fastNoDays: 'Keep at least one day, or set the schedule to Off.',
    fastPreview: 'Eat {start}–{end} · fast {fast} h',
    fastSkips: 'Skipped: {list}',
    fastCaution: 'Not for pregnancy or breastfeeding, under-18s, anyone with a history of eating disorders, or people taking insulin or other glucose-lowering medicine — unless your clinician agrees. Stop if you feel dizzy, faint or unwell. Water, plain tea and black coffee are fine while fasting.',
    fastCalNote: 'Changed your schedule? Delete the old Eat2Beat events from your calendar, then add the reminders again (the app offers a fresh file when it notices).',
    fastBefore: 'Fasting — window opens at {time} (in {left})',
    fastOpen: 'Eating window open until {time} ({left} left)',
    fastAfter: 'Window closed at {time} — fasting until tomorrow',
    fastDayTitle: 'Fasting day',
    skippedFasting: 'Skipped — fasting',
    windowCloses: 'Eating window closes',
    fastCloseBody: 'Your eating window is closing — fasting starts now.',
    fastReportLine: '{mode}: eating window {start}–{end}, {days}.',
    everyDay: 'every day',
    remindersFastNote: 'Your fasting schedule shifts meal reminders on fasting days and adds a “window closes” alert.',
    fwFast: 'On a fasting day the goal is still 5 foods and 5 defense systems; only the number of meals drops (to 4 or 3).',
    weekOutdated: 'This week plan was made under a different fasting schedule. Re-plan to match it.',
    // [v1.4.0] Fasting streak, water & tea, weekly summary
    fluidsTitle: 'Water & tea',
    waterLabel: 'Water',
    teaLabel: 'Tea',
    fluidAdd: 'Add one {what}',
    fluidRemove: 'Remove one {what}',
    fluidFastNote: 'Plain water, unsweetened tea and black coffee are fine while fasting.',
    windowStreak: 'Window streak: {n} days',
    windowKeptWeek: 'kept {k} of {s} this week',
    windowMarkOut: 'I ate outside my window',
    windowMarkKept: 'Marked outside window — tap to undo',
    windowKeptNote: 'A fasting day counts as kept once you log food, unless you mark it.',
    weeklySummary: 'Weekly summary',
    wsEmpty: 'Log a few days to see your weekly summary.',
    wsComplete: 'Complete 5×5×5 days: {n} of 7',
    wsAvgSys: 'Average defense systems per day: {n} of 5',
    wsFast: 'Fasting windows kept: {k} of {s}',
    wsFluids: 'Water {w} glasses/day · tea {t} cups/day (days logged)',
    wsWeakest: 'Weakest system: {name} — covered on {n} of 7 days',
    wsTry: 'Try this week:',
    wsAddGrocery: 'Add to grocery list',
    wsAdded: 'Added {n} to your grocery list',
    avgWater: 'Average water (glasses/day)',
    reportKept: 'Fasting window kept {k} of {s} scheduled days (last 7 days).',
    wsAllCovered: 'All 5 defense systems were covered on every logged day.',
    // [v1.4.1] Backup reminder
    backupDueTitle: 'Back up your data',
    backupDueBody: 'Everything lives on this phone only. Your last backup was {date}.',
    backupDueNever: 'Everything lives on this phone only, and you haven’t exported a backup yet.',
    backupLater: 'Remind me in {n} days',
    backupLast: 'Last backup: {date}',
    backupNever: 'No backup yet',
    // [v1.5.0] Ramp-up
    rampEase: 'Ease in gradually',
    rampFrom: 'Start with a window of',
    rampLength: 'Ease in over',
    rampWeeksN: '{n} weeks',
    rampWeek: 'Ramp-up week {w} of {weeks}: {hours} h window, heading to {target} h',
    rampDone: 'Ramp-up finished: you are at your {target} h target window.',
    rampNone: 'Your target window is already the widest, so there is nothing to ease into.',
    rampCalNote: 'The calendar file uses your target window; in-app reminders follow the weekly ramp.',
    // [v1.6.0] Fasting overlay on the month calendar
    fastKeptShort: 'window kept',
    fastMissedShort: 'window missed',
    fastMonth: 'Fasting windows kept this month: {k} of {s}',
    // [v1.7.0] Per-day windows + calendar update prompt
    fastCustom: 'Different times on certain days',
    fastCustomHint: 'Pick a different first meal and/or window length for a day, for example a later start at the weekend. "Default" follows the settings above.',
    fastDefault: 'Default',
    rampCustomNote: 'A day with its own window length is not part of the ramp-up.',
    calStale: 'Your fasting schedule changed since you saved the calendar file. Calendar apps can\'t update old events: delete the old Eat2Beat events, then add this new file.',
    calUpdate: 'Update calendar file',
    // [v1.8.0] Share a schedule by link
    sharePlan: 'Share my schedule',
    sharePlanText: 'My Eat2Beat fasting schedule: {summary}. Open this link to try it:',
    importTitle: 'Use this fasting schedule?',
    importFrom: 'Someone shared this schedule with you. The link carries only the schedule: no food log or personal data. Nothing changes until you confirm.',
    importReplace: 'This replaces the current schedule for {name}.',
    importUse: 'Use this schedule',
    importDone: 'Schedule applied',
    importBad: 'That link isn\'t a valid Eat2Beat schedule.',
    // [v1.9.0] QR code for a shared schedule
    qrShow: 'Show QR code',
    qrTitle: 'Scan to get this schedule',
    qrAlt: 'QR code containing the link to your fasting schedule',
    qrHint: 'Point a phone camera at the code to open the schedule. Like the link, it carries only the schedule, never your log.',
    qrTooLong: 'This schedule is too long for a QR code. Share the link instead.',
    // [v1.10.0] Storage warning, unreadable-data recovery, complete-day label
    storageWarnTitle: 'Changes aren\'t being saved',
    storageWarnBody: 'Storage on this device is full or blocked, so new entries will be lost when you close the app. Download a backup now to keep them.',
    corruptTitle: 'Saved data couldn\'t be read',
    corruptBody: 'Eat2Beat started fresh because the data saved on this device was unreadable. A copy was kept and may be partly readable. Download it if you want to try to recover it.',
    corruptDownload: 'Download the unreadable copy',
    corruptDismiss: 'Delete the copy',
    dayCompleteLabel: 'complete day',
    durHM: '{h} h {m} min',
    durM: '{m} min',
    version: 'Version'
  };

  let dict = EN, langCode = 'en';
  function t(key, vars) {
    let s = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key);
    if (typeof s !== 'string') s = String(key);
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m; });
    return s;
  }
  /** Accept only string values for known keys (a bad locale file can't add or break keys). */
  function setLocale(code, ui) {
    if (!ui || typeof ui !== 'object' || code === 'en') { dict = EN; langCode = 'en'; return; }
    const d = Object.create(null);
    Object.keys(EN).forEach(function (k) { d[k] = typeof ui[k] === 'string' && ui[k] ? ui[k].slice(0, 600) : EN[k]; });
    dict = d; langCode = code;
  }
  root.E2B_I18N = Object.freeze({ t: t, setLocale: setLocale, lang: function () { return langCode; }, EN_KEYS: Object.freeze(Object.keys(EN)) });
})(typeof window !== 'undefined' ? window : globalThis);
