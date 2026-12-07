// ar_reminder_intertemporal.js — AR WITH REMINDER condition ONLY
// Intertemporal choice: constant OFF-SCREEN default $25 today (smaller-sooner, SS).
// Only the changing larger-later (LL) option from questions.csv is shown on screen.
// Buttons remind participants of the default:
//   "I choose the on-screen option" (LL)  /  "I choose $25 today" (off-screen default SS).
// PsychoJS 2024.2.4 — run on Pavlovia. Place questions.csv next to this file.
//
// questions.csv must have (at least) these two columns, one row per main trial (80 rows):
//   LL_amount   e.g. 12.50   (dollars, > 10)
//   LL_delay    e.g. 30      (days, > 0)
//   k_indiff    optional — hyperbolic k at which this LL is worth $25 now (logged)

import { core, data, util, visual } from './lib/psychojs-2024.2.4.js';
const { PsychoJS } = core;
const { Scheduler } = util;

// ======================================================================
// SETTINGS — edit here
// ======================================================================
const CONDITION       = 'AR_reminder';
const COMPLETION_CODE = '86525';
const STIM_FILE       = 'questions.csv';
const COL_AMOUNT      = 'LL_amount';
const COL_DELAY       = 'LL_delay';
const EXPECTED_TRIALS = 80;

// ---------------- DEBUG MODE ----------------
// Prints per-trial checks in the browser console (F12 / Cmd+Opt+J -> Console):
// what was on screen, what was clicked, what was written to the data file, and
// independent cross-checks of dwell times. Turn it on EITHER by setting
// DEBUG = true below, OR by adding  &debug=1  (or ?debug=1) to the experiment URL.
// Leave DEBUG = false for real participants.
const DEBUG = false ||
  (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1');
const DEBUG_FAST = true;   // in debug mode, Continue buttons appear after 0.5 s instead of 1-5 s

const DEFAULT_OPT  = { amount: 25, delay: 0 };   // smaller-sooner, constant, off-screen
const PRACTICE_OPT = { amount: 34, delay: 20 };  // practice LL option (not in the main set; not analysed)

// Button labels (left = on-screen LL, right = off-screen default SS)
const ACCEPT_LABEL = 'I choose the on-screen option';
const REJECT_LABEL = 'I choose $25 today';
const BTN_TEXT_H   = 0.035;
const BTN_W        = 0.54;   // wide enough for "I choose the on-screen option" on one line (~0.46)

// ROI layout (units = 'height', origin = centre; screen spans y = -0.5..0.5)
// Two ROIs side by side (HORIZONTAL), same columns as the BOV boxes, with the
// between-trial Continue button in the gap between them.
const AR_LEFT_X  = -0.30;    // left box spans  x = -0.465 .. -0.135
const AR_RIGHT_X =  0.30;    // right box spans x =  0.135 ..  0.465  (gap = 0.27; Continue sits in it)
const AR_BOX_Y   =  0.14;    // both boxes span y = 0.04 .. 0.24 (same height as Continue)
// Response buttons side by side below the boxes
const AR_BTN_LEFT_X  = -0.32;  // buttons span x = -0.59 .. -0.05
const AR_BTN_RIGHT_X =  0.32;  // and 0.05 .. 0.59 (gap = 0.10; fits 4:3 screens too)
const AR_BTN_Y       = -0.36; // buttons span y = -0.41 .. -0.31 (same row as BOV buttons)
const COVER_W    =  0.33;
const COVER_H    =  0.20;
const BTN_H      =  0.10;
const CONT_Y     = -0.4;     // Continue on instruction screens
// Continue between trials (and on the screens right before practice/main) sits at the
// CENTRE of the box layout, so the mouse starts every trial equidistant from the boxes
// and outside all of them.
const CONT_MID_Y = 0.14;     // same height as the boxes, centred in the gap between them
const CONT_MID_W = 0.24;     // narrower than the gap between columns, so it never overlaps a box

// ======================================================================
// Experiment setup
// ======================================================================
const expName = 'intertemporal_AR_reminder';
const expInfo = {
  'Prolific ID': '',
  'session': `${util.pad(Number.parseFloat(util.randint(0, 999999)).toFixed(0), 6)}`,
};

const psychoJS = new PsychoJS({ debug: true });

psychoJS.openWindow({
  fullscr: true,
  color: new util.Color([0, 0, 0]),
  units: 'height',
  waitBlanking: true,
});

psychoJS.schedule(psychoJS.gui.DlgFromDict({ dictionary: expInfo, title: expName }));

const flowScheduler = new Scheduler(psychoJS);
const dialogCancelScheduler = new Scheduler(psychoJS);
psychoJS.scheduleCondition(
  () => psychoJS.gui.dialogComponent.button === 'OK',
  flowScheduler, dialogCancelScheduler
);
dialogCancelScheduler.add(quitPsychoJS, '', false);

// ---------------- Flow ----------------
flowScheduler.add(updateInfo);
flowScheduler.add(experimentInit);
flowScheduler.add(loadStimuli);

addScreen(flowScheduler, 'welcome1');
addScreen(flowScheduler, 'welcome2');
addScreen(flowScheduler, 'welcome3');
addScreen(flowScheduler, 'taskIns1');
addScreen(flowScheduler, 'taskIns2');
addScreen(flowScheduler, 'taskIns3');
addScreen(flowScheduler, 'practiceIns');

const practiceScheduler = new Scheduler(psychoJS);
flowScheduler.add(loopBegin, practiceScheduler, 'practice');
flowScheduler.add(practiceScheduler);
flowScheduler.add(loopEnd, 'practice');

addScreen(flowScheduler, 'mainIns');

const mainScheduler = new Scheduler(psychoJS);
flowScheduler.add(loopBegin, mainScheduler, 'main');
flowScheduler.add(mainScheduler);
flowScheduler.add(loopEnd, 'main');

flowScheduler.add(EndRoutineBegin());
flowScheduler.add(EndRoutineEachFrame());
flowScheduler.add(EndRoutineEnd());
flowScheduler.add(quitPsychoJS, `End of Experiment. Completion Code: ${COMPLETION_CODE}`, true);

psychoJS.start({
  expName,
  expInfo,
  resources: [{ name: STIM_FILE, path: STIM_FILE }],
});
psychoJS.experimentLogger.setLevel(core.Logger.ServerLevel.INFO);

// ======================================================================
// Helpers
// ======================================================================
function shuffleInPlace(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Balanced, shuffled list of layouts (each combo appears equally often)
function balancedLayout(n, combos) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ ...combos[i % combos.length] });
  return shuffleInPlace(out);
}

function fmtAmount(a) {
  const n = Number(a);
  return '$' + (Number.isInteger(n) ? n : n.toFixed(2));
}
function fmtDelay(d) {
  const n = Number(d);
  if (n === 0) return 'today';                   // box text for the default: "today"
  return `${n} ${n === 1 ? 'day' : 'days'}`;   // box text, e.g. "30 days"
}
const toMs = (s) => Math.round(s * 1000);

// ---------------- Debug helpers ----------------
const debugTrials = [];                                   // one summary per trial
if (DEBUG && typeof window !== 'undefined') window.expDebug = debugTrials;   // type expDebug in console
function dbg(...args) { if (DEBUG) console.log('%c[DEBUG]', 'color:#0a8;font-weight:bold', ...args); }

// Close the currently open box visit (independent record used to cross-check dwell)
function closeVisit(t) {
  const v = tr.visitLog[tr.visitLog.length - 1];
  if (v && v.end === null) {
    v.end = t;
    dbg(`   close ${v.box} after ${toMs(t - v.start)} ms`);
  }
}

function debugSummary() {
  const main = debugTrials.filter((d) => d.type === 'main');
  const bad = main.filter((d) => d.failed > 0);
  console.log(`%c[DEBUG] MAIN TASK DONE: ${main.length} trials, ${bad.length} with failed checks`,
    `color:${bad.length ? '#d33' : '#0a8'};font-weight:bold;font-size:14px`);
  console.table(main.map(({ details, ...row }) => row));
  const layoutCounts = {};
  main.forEach((d) => { layoutCounts[d.layout] = (layoutCounts[d.layout] || 0) + 1; });
  console.log('[DEBUG] counterbalancing (trials per layout):', layoutCounts);
  const rows = new Set(main.map((d) => d.stim_row));
  console.log(`[DEBUG] distinct CSV rows used: ${rows.size} of ${stimuli.length}` +
    (rows.size === stimuli.length ? '  (PASS: every row used once)' : '  (FAIL)'));
  console.log('[DEBUG] Per-trial details (visits, recorded row, checks): expDebug[i].details');
}

// Print one trial's report. `checks` is a list of {check, ok, detail}.
function debugPrint(rec, checks, boxTable, extra) {
  const nFail = checks.filter((c) => !c.ok).length;
  const title = `Trial ${tr.trialNum} (${tr.type})  ${nFail ? '\u2716 ' + nFail + ' FAILED' : '\u2714 all ' + checks.length + ' checks passed'}` +
    `  |  choice=${rec.choice} (${rec.choice_side})  RT=${rec.RT_ms} ms  |  ${extra}`;
  const style = `color:${nFail ? '#d33' : '#0a8'};font-weight:bold`;
  (nFail ? console.group : console.groupCollapsed)('%c[DEBUG] ' + title, style);
  console.log('Boxes (dwell from frame counter vs. from enter/leave timestamps):');
  console.table(boxTable);
  console.log('Box visits in order:');
  console.table(tr.visitLog.map((v, i) => ({
    n: i + 1, box: v.box, contains: `${tr.boxInfo[v.box].option}_${tr.boxInfo[v.box].attr}`,
    text: tr.boxInfo[v.box].text, open_ms: toMs(v.start), close_ms: toMs(v.end), duration_ms: toMs(v.end - v.start),
  })));
  console.log('Checks:');
  console.table(checks.map((c) => ({ check: c.check, result: c.ok ? 'PASS' : 'FAIL', detail: c.detail })));
  console.log('Row written to the data file:', rec);
  console.groupEnd();
  debugTrials.push({
    trial: tr.trialNum, type: tr.type, stim_row: tr.stim.row, layout: JSON.stringify(tr.layout),
    LL_amount: rec.LL_amount, LL_delay: rec.LL_delay, choice: rec.choice, RT_ms: rec.RT_ms,
    passed: checks.length - nFail, failed: nFail,
    details: { recorded: rec, visits: tr.visitLog.slice(), checks, boxes: boxTable },
  });
}

// Click edge detection: a click only counts if the button was released first
// (prevents one click from carrying over into the next screen).
let _wasPressed = true;
function resetClick() { _wasPressed = true; }
function newClick(m) {
  const pressed = m.getPressed()[0] === 1;
  const fresh = pressed && !_wasPressed;
  _wasPressed = pressed;
  return fresh;
}

// ======================================================================
// updateInfo
// ======================================================================
let frameDur;
function updateInfo() {
  expInfo['date'] = util.MonotonicClock.getDateStr();
  expInfo['expName'] = expName;
  expInfo['condition'] = CONDITION;
  expInfo['psychopyVersion'] = '2024.2.4';
  expInfo['frameRate'] = psychoJS.window.getActualFrameRate();
  frameDur = (typeof expInfo['frameRate'] !== 'undefined')
    ? 1.0 / Math.round(expInfo['frameRate']) : 1.0 / 60.0;
  util.addInfoFromUrl(expInfo);
  return Scheduler.Event.NEXT;
}

// ======================================================================
// experimentInit — create all stimuli
// ======================================================================
let mouse, trialClock;
const screens = {};
let disp = {}, cover = {};
let leftBtnRect, rightBtnRect, leftBtnText, rightBtnText;
let contRect, contText;
let End_text, EndRect, EndText;

// opts.beforeTrial = true: Continue in the centre of the box layout, text below it
// (used for the screens right before practice and the main task).
function makeScreen(text, delaySec, textHeight = 0.035, opts = {}) {
  const textY = opts.beforeTrial ? -0.22 : 0.08;   // text below the centred Continue
  const contY = opts.beforeTrial ? CONT_MID_Y : CONT_Y;
  const contW = opts.beforeTrial ? CONT_MID_W : 0.30;
  return {
    text: new visual.TextStim({
      win: psychoJS.window, text, font: 'Arial', pos: [0, textY],
      height: textHeight, wrapWidth: 1.3, color: new util.Color('white'),
    }),
    rect: new visual.Rect({
      win: psychoJS.window, width: contW, height: 0.10, pos: [0, contY],
      fillColor: new util.Color('white'), lineColor: new util.Color('black'),
    }),
    label: new visual.TextStim({
      win: psychoJS.window, text: 'Continue', font: 'Arial', pos: [0, contY],
      height: 0.04, color: new util.Color('black'),
    }),
    delay: (DEBUG && DEBUG_FAST) ? 0.5 : delaySec,
    clock: new util.Clock(),
    shown: false,
  };
}

function experimentInit() {
  mouse = new core.Mouse({ win: psychoJS.window });
  trialClock = new util.Clock();

  const D = DEFAULT_OPT.delay === 0                // "$25 today" in sentences
    ? `${fmtAmount(DEFAULT_OPT.amount)} today`
    : `${fmtAmount(DEFAULT_OPT.amount)} in ${fmtDelay(DEFAULT_OPT.delay)}`;

  // ---------- Instruction screens ----------
  screens.welcome1 = makeScreen(
    'Welcome to the study!\n\nDo NOT close or minimize this screen.', 5, 0.04);

  screens.welcome2 = makeScreen(
    'In this study, you will make decisions about receiving money at different times.', 5);

  screens.welcome3 = makeScreen(
    'You will also have an opportunity to earn a bonus.\n\n' +
    'Ten participants will be selected at random, and one of their decisions will be ' +
    'randomly chosen and paid out. For example, if you chose "$36 in 60 days" on the ' +
    'selected decision, then in 60 days from the study date you will receive $36.\n\n' +
    'Because any of your choices may determine your bonus, please consider each decision ' +
    'carefully. There are no trick questions.', 5);

  // Task instructions, split over three screens
  screens.taskIns1 = makeScreen(
    `In this task, you will make ${EXPECTED_TRIALS} decisions.\n\n` +
    `In each decision, you are choosing between ${D} and the option hidden behind the boxes ` +
    'on the screen.', 5);

  screens.taskIns2 = makeScreen(
    'The information on the screen is hidden behind black boxes. Move your mouse over a box ' +
    'to reveal it; the box closes again when the mouse leaves it.', 5);

  screens.taskIns3 = makeScreen(
    'To make your decision, click one of the two buttons below the boxes:\n\n' +
    `"${ACCEPT_LABEL}" \u2014 you choose the option hidden behind the boxes.\n\n` +
    `"${REJECT_LABEL}" \u2014 you choose ${D}.`, 5);

  screens.practiceIns = makeScreen(
    'Practice\n\n' +
    'You will now complete ONE practice question.\n' +
    'Hover over the black boxes to reveal the amount and the delay.\n' +
    'Then click one of the two buttons to make your choice.', 1, 0.035, { beforeTrial: true });

  screens.mainIns = makeScreen(
    'Practice is finished.\n\n' +
    'You are now moving on to the main task. The task is the same as the practice.\n\n' +
    `Remember that you are choosing between ${D} and the option hidden behind the boxes.\n` +
    'Your choices may determine your bonus payment.', 1, 0.035, { beforeTrial: true });

  // ---------- Trial stimuli: 2 ROIs ----------
  const pos = { L: [AR_LEFT_X, AR_BOX_Y], R: [AR_RIGHT_X, AR_BOX_Y] };
  for (const k of Object.keys(pos)) {
    disp[k] = new visual.TextStim({
      win: psychoJS.window, text: '', font: 'Arial', pos: pos[k],
      height: 0.05, color: new util.Color('white'),
    });
    cover[k] = new visual.Rect({
      win: psychoJS.window, width: COVER_W, height: COVER_H, pos: pos[k],
      fillColor: new util.Color('black'), lineColor: new util.Color('white'), opacity: 1,
    });
  }

  leftBtnRect = new visual.Rect({
    win: psychoJS.window, width: BTN_W, height: BTN_H, pos: [AR_BTN_LEFT_X, AR_BTN_Y],
    fillColor: new util.Color('white'), lineColor: new util.Color('black'),
  });
  rightBtnRect = new visual.Rect({
    win: psychoJS.window, width: BTN_W, height: BTN_H, pos: [AR_BTN_RIGHT_X, AR_BTN_Y],
    fillColor: new util.Color('white'), lineColor: new util.Color('black'),
  });
  leftBtnText = new visual.TextStim({
    win: psychoJS.window, text: ACCEPT_LABEL, font: 'Arial', pos: [AR_BTN_LEFT_X, AR_BTN_Y],
    height: BTN_TEXT_H, wrapWidth: BTN_W - 0.02, color: new util.Color('black'),
  });
  rightBtnText = new visual.TextStim({
    win: psychoJS.window, text: REJECT_LABEL, font: 'Arial', pos: [AR_BTN_RIGHT_X, AR_BTN_Y],
    height: BTN_TEXT_H, wrapWidth: BTN_W - 0.02, color: new util.Color('black'),
  });

  // ---------- Between-trial Continue ----------
  contRect = new visual.Rect({
    win: psychoJS.window, width: CONT_MID_W, height: 0.10, pos: [0, CONT_MID_Y],
    fillColor: new util.Color('white'), lineColor: new util.Color('black'),
  });
  contText = new visual.TextStim({
    win: psychoJS.window, text: 'Continue', font: 'Arial', pos: [0, CONT_MID_Y],
    height: 0.04, color: new util.Color('black'),
  });

  // ---------- End ----------
  End_text = new visual.TextStim({
    win: psychoJS.window, text: 'End of Experiment\n\nThank you for participating!',
    font: 'Arial', pos: [0, 0.25], height: 0.06, wrapWidth: 1.3, color: new util.Color('white'),
  });
  EndRect = new visual.Rect({
    win: psychoJS.window, width: 0.50, height: 0.20, pos: [0, 0],
    fillColor: new util.Color('darkgrey'), lineColor: new util.Color('black'),
  });
  EndText = new visual.TextStim({
    win: psychoJS.window, text: `Completion Code: ${COMPLETION_CODE}\n(click to finish)`,
    font: 'Arial', pos: [0, 0], height: 0.04, color: new util.Color('white'),
  });

  return Scheduler.Event.NEXT;
}

// ======================================================================
// Load stimuli from CSV (random order per participant)
// ======================================================================
let stimuli = [];
let layouts = [];

function loadStimuli() {
  let rows;
  try {
    rows = data.TrialHandler.importConditions(psychoJS.serverManager, STIM_FILE);
  } catch (e) {
    rows = new data.TrialHandler({
      psychoJS, nReps: 1, method: data.TrialHandler.Method.SEQUENTIAL,
      trialList: STIM_FILE, name: 'stim_loader',
    }).trialList;
  }

  stimuli = rows
    .map((r, i) => ({ row: i + 1, amount: Number(r[COL_AMOUNT]), delay: Number(r[COL_DELAY]),
                     k: (r.k_indiff !== undefined) ? Number(r.k_indiff) : null }))
    .filter((s) => Number.isFinite(s.amount) && Number.isFinite(s.delay));
  shuffleInPlace(stimuli);

  if (stimuli.length !== EXPECTED_TRIALS) {
    console.warn(`[loadStimuli] expected ${EXPECTED_TRIALS} rows, found ${stimuli.length}`);
  }

  // Counterbalance which box (left/right) shows the amount: 50/50, shuffled
  layouts = balancedLayout(stimuli.length, [
    { amountOnLeft: 1 },
    { amountOnLeft: 0 },
  ]);

  console.log('[loadStimuli]', stimuli.length, 'stimuli loaded');
  if (DEBUG) {
    console.log('%c[DEBUG] DEBUG MODE IS ON — do not use this run for real data', 'color:#d33;font-weight:bold;font-size:14px');
    console.table(stimuli.map((s, i) => ({ trial: i + 1, csv_row: s.row, LL_amount: s.amount, LL_delay: s.delay, ...layouts[i] })));
  }
  return Scheduler.Event.NEXT;
}

// ======================================================================
// Generic instruction screen (text + Continue appearing after a delay)
// ======================================================================
function addScreen(sched, key) {
  sched.add(function () {
    const s = screens[key];
    s.clock.reset();
    s.shown = false;
    s.text.setAutoDraw(true);
    s.rect.setAutoDraw(false);
    s.label.setAutoDraw(false);
    resetClick();
    return Scheduler.Event.NEXT;
  });
  sched.add(function () {
    const s = screens[key];
    if (!s.shown && s.clock.getTime() >= s.delay) {
      s.shown = true;
      s.rect.setAutoDraw(true);
      s.label.setAutoDraw(true);
    }
    const clicked = newClick(mouse);
    if (s.shown && clicked && s.rect.contains(mouse)) return Scheduler.Event.NEXT;
    return Scheduler.Event.FLIP_REPEAT;
  });
  sched.add(function () {
    const s = screens[key];
    s.text.setAutoDraw(false);
    s.rect.setAutoDraw(false);
    s.label.setAutoDraw(false);
    return Scheduler.Event.NEXT;
  });
}

// ======================================================================
// Loops (practice: 1 trial, main: one trial per CSV row)
// ======================================================================
const loops = {};
let mainIdx = -1;

function loopBegin(loopScheduler, type) {
  const n = (type === 'practice') ? 1 : stimuli.length;
  const loop = new data.TrialHandler({
    psychoJS, nReps: n, method: data.TrialHandler.Method.SEQUENTIAL,
    trialList: [null], name: `${type}_trials`,
  });
  loops[type] = loop;
  // Not registered with psychoJS.experiment.addLoop(): trial bookkeeping is done by this
  // script (trial_type / trial_num), so the loop's own columns would only be noise.
  if (type === 'main') mainIdx = -1;

  for (const thisTrial of loop) {
    loopScheduler.add(TrialBegin(type));
    loopScheduler.add(TrialEachFrame());
    loopScheduler.add(TrialEnd());
    loopScheduler.add(ContinueBegin());
    loopScheduler.add(ContinueEachFrame());
    loopScheduler.add(ContinueEnd());
  }
  return Scheduler.Event.NEXT;
}

function loopEnd(type) {
  if (DEBUG && type === 'main') debugSummary();
  return Scheduler.Event.NEXT;
}

// ======================================================================
// AR trial
// ======================================================================
const BOXES = ['L', 'R'];
let tr = null; // current trial state

function getAOI() {
  for (const k of BOXES) if (cover[k].contains(mouse)) return k;
  return 'OUT';
}

function TrialBegin(type) {
  return function () {
    let stim, layout, trialNum;
    if (type === 'practice') {
      stim = { row: 0, ...PRACTICE_OPT };
      layout = { amountOnLeft: 1 };
      trialNum = 0;
    } else {
      mainIdx += 1;
      stim = stimuli[mainIdx];
      layout = layouts[mainIdx];
      trialNum = mainIdx + 1;
    }

    const amountBox = layout.amountOnLeft ? 'L' : 'R';
    const boxInfo = {};
    for (const k of BOXES) {
      const attr = (k === amountBox) ? 'amount' : 'delay';
      boxInfo[k] = {
        option: 'LL', attr,
        text: attr === 'amount' ? fmtAmount(stim.amount) : fmtDelay(stim.delay),
      };
    }

    tr = {
      type, trialNum, stim, layout, boxInfo,
      prevT: 0, curAOI: 'OUT',
      dwell:  { L: 0, R: 0, OUT: 0 },
      visits: { L: 0, R: 0 },
      seq: [], seqT: [], visitLog: [],
      choiceSide: null, choice: null, rt: null,
    };

    for (const k of BOXES) {
      disp[k].setText(boxInfo[k].text);
      cover[k].opacity = 1.0;
      disp[k].setAutoDraw(true);
    }
    for (const k of BOXES) cover[k].setAutoDraw(true); // covers drawn on top of text
    [leftBtnRect, rightBtnRect, leftBtnText, rightBtnText].forEach((c) => c.setAutoDraw(true));

    dbg(`── Trial ${trialNum} (${type}) started ──  boxes: ` +
      BOXES.map((k) => `${k}=${boxInfo[k].option}_${boxInfo[k].attr} "${boxInfo[k].text}"`).join(', '));
    resetClick();
    trialClock.reset();
    return Scheduler.Event.NEXT;
  };
}

function TrialEachFrame() {
  return function () {
    const t = trialClock.getTime();
    const dt = t - tr.prevT;
    tr.prevT = t;

    // time since last frame belongs to where the mouse was
    if (dt > 0) tr.dwell[tr.curAOI] += dt;

    const aoi = getAOI();
    if (aoi !== tr.curAOI) {
      if (tr.curAOI !== 'OUT') closeVisit(t);
      if (aoi !== 'OUT') {
        tr.visits[aoi] += 1;
        tr.seq.push(aoi);
        tr.seqT.push(toMs(t));
        tr.visitLog.push({ box: aoi, start: t, end: null });
        dbg(`   open  ${aoi} (${tr.boxInfo[aoi].option}_${tr.boxInfo[aoi].attr} "${tr.boxInfo[aoi].text}") at ${toMs(t)} ms`);
      }
      tr.curAOI = aoi;
    }

    for (const k of BOXES) cover[k].opacity = (aoi === k) ? 0.0 : 1.0;

    if (newClick(mouse)) {
      if (leftBtnRect.contains(mouse)) {
        tr.choiceSide = 'left';  tr.choice = 'LL'; tr.rt = t;   // accept on-screen option
      } else if (rightBtnRect.contains(mouse)) {
        tr.choiceSide = 'right'; tr.choice = 'SS'; tr.rt = t;   // choose off-screen default
      }
    }
    if (tr.choice !== null) {
      dbg(`   click ${tr.choiceSide.toUpperCase()} button "${(tr.choiceSide === 'left' ? leftBtnText : rightBtnText).text}" at ${toMs(tr.rt)} ms`);
      return Scheduler.Event.NEXT;
    }
    return Scheduler.Event.FLIP_REPEAT;
  };
}

function TrialEnd() {
  return function () {
    for (const k of BOXES) { disp[k].setAutoDraw(false); cover[k].setAutoDraw(false); }
    [leftBtnRect, rightBtnRect, leftBtnText, rightBtnText].forEach((c) => c.setAutoDraw(false));
    if (tr.curAOI !== 'OUT') closeVisit(tr.rt);   // a box was still open at the click

    const amountBox = tr.layout.amountOnLeft ? 'L' : 'R';
    const delayBox  = tr.layout.amountOnLeft ? 'R' : 'L';

    const rec = {};   // copy of everything written to the data file (for debug checks)
    const add = (k, v) => { rec[k] = v; psychoJS.experiment.addData(k, v); };
    add('condition', CONDITION);
    add('trial_type', tr.type);
    add('trial_num', tr.trialNum);
    add('stim_row', tr.stim.row);
    add('SS_amount', DEFAULT_OPT.amount);
    add('SS_delay', DEFAULT_OPT.delay);
    add('LL_amount', tr.stim.amount);
    add('LL_delay', tr.stim.delay);
    add('k_indiff', tr.stim.k ?? null);   // discount rate at which LL ~ $25 now
    add('amount_on_left', tr.layout.amountOnLeft);
    add('text_L', tr.boxInfo.L.text);
    add('text_R', tr.boxInfo.R.text);
    add('left_button_label', ACCEPT_LABEL);
    add('right_button_label', REJECT_LABEL);

    add('choice_side', tr.choiceSide);
    add('choice_label', tr.choiceSide === 'left' ? ACCEPT_LABEL : REJECT_LABEL);
    add('choice', tr.choice);                         // 'LL' (accept) or 'SS' (reject)
    add('choice_LL', tr.choice === 'LL' ? 1 : 0);
    add('RT_ms', toMs(tr.rt));

    add('dwell_L_ms', toMs(tr.dwell.L));
    add('dwell_R_ms', toMs(tr.dwell.R));
    add('dwell_OUT_ms', toMs(tr.dwell.OUT));
    add('visits_L', tr.visits.L);
    add('visits_R', tr.visits.R);
    add('dwell_LL_amount_ms', toMs(tr.dwell[amountBox]));
    add('dwell_LL_delay_ms',  toMs(tr.dwell[delayBox]));
    add('visits_LL_amount', tr.visits[amountBox]);
    add('visits_LL_delay',  tr.visits[delayBox]);

    // order in which boxes were opened, and onset of each opening (ms from trial start)
    add('aoi_sequence', tr.seq.join(';'));
    add('aoi_attr_sequence', tr.seq.map((k) => `LL_${tr.boxInfo[k].attr}`).join(';'));
    add('aoi_onset_ms', tr.seqT.join(';'));
    // duration of each opening (ms), in the same order as aoi_sequence / aoi_onset_ms
    add('aoi_duration_ms', tr.visitLog.map((v) => toMs(v.end - v.start)).join(';'));

    if (DEBUG) debugReport(rec);
    psychoJS.experiment.nextEntry();
    return Scheduler.Event.NEXT;
  };
}

// ---------------- Debug: per-trial checks (AR) ----------------
// Each check re-derives the answer from what was actually DRAWN on screen,
// independently of the code that wrote the data, and compares.
function debugReport(rec) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ check: name, ok: !!ok, detail });

  // Choice: read the label of the button that was clicked
  const btnText = (rec.choice_side === 'left' ? leftBtnText : rightBtnText).text;
  const expChoice = btnText === ACCEPT_LABEL ? 'LL' : 'SS';
  check('choice = meaning of clicked button', rec.choice === expChoice,
    `clicked "${btnText}" -> expected ${expChoice}, saved ${rec.choice}`);
  check('choice_LL consistent', rec.choice_LL === (expChoice === 'LL' ? 1 : 0), `saved choice_LL=${rec.choice_LL}`);
  check('choice_label = clicked button text', rec.choice_label === btnText, `saved "${rec.choice_label}"`);
  check('RT > 0', rec.RT_ms > 0, `${rec.RT_ms} ms`);

  // Stimulus values
  const drawn = BOXES.map((k) => disp[k].text);
  check('LL_amount / LL_delay = drawn boxes',
    drawn.includes(fmtAmount(rec.LL_amount)) && drawn.includes(fmtDelay(rec.LL_delay)),
    `drawn [${drawn.join(', ')}], saved $${rec.LL_amount} / ${rec.LL_delay} days`);
  const leftIsAmount = disp.L.text.startsWith('$');
  check('amount_on_left = drawn layout', rec.amount_on_left === (leftIsAmount ? 1 : 0), `left box shows "${disp.L.text}", saved ${rec.amount_on_left}`);

  // Dwell: frame-counter dwell (what is saved) vs. sum of enter->leave timestamps (independent)
  const fromVisits = {}, nVisits = {};
  for (const k of BOXES) { fromVisits[k] = 0; nVisits[k] = 0; }
  for (const v of tr.visitLog) { fromVisits[v.box] += v.end - v.start; nVisits[v.box] += 1; }
  for (const k of BOXES) {
    const saved = rec[`dwell_${k}_ms`], indep = toMs(fromVisits[k]);
    check(`dwell ${k} (frame counter vs timestamps)`, Math.abs(saved - indep) <= 2,
      `saved ${saved} ms, from enter/leave times ${indep} ms`);
    check(`visits ${k}`, rec[`visits_${k}`] === nVisits[k], `saved ${rec[`visits_${k}`]}, counted ${nVisits[k]}`);
  }
  // Dwell adds up: all boxes + outside = RT
  const total = BOXES.reduce((a, k) => a + rec[`dwell_${k}_ms`], 0) + rec.dwell_OUT_ms;
  check('dwell boxes + OUT = RT', Math.abs(total - rec.RT_ms) <= BOXES.length + 2,
    `sum ${total} ms vs RT ${rec.RT_ms} ms (rounding tolerance ${BOXES.length + 2} ms)`);
  // Saved text matches what was drawn
  for (const k of BOXES) {
    check(`text_${k} = drawn text`, rec[`text_${k}`] === disp[k].text, `saved "${rec[`text_${k}`]}", drawn "${disp[k].text}"`);
  }
  check('aoi_sequence matches visits', rec.aoi_sequence === tr.visitLog.map((v) => v.box).join(';'),
    `saved "${rec.aoi_sequence}"`);
  // Per-opening durations: one per opening, and they add up to each box's dwell
  const durs = rec.aoi_duration_ms === '' ? [] : rec.aoi_duration_ms.split(';').map(Number);
  check('aoi_duration_ms: one value per opening', durs.length === tr.visitLog.length,
    `${durs.length} durations, ${tr.visitLog.length} openings`);
  for (const k of BOXES) {
    const sumK = tr.visitLog.reduce((acc, v, i) => acc + (v.box === k ? (durs[i] || 0) : 0), 0);
    check(`sum of ${k} opening durations = dwell_${k}`, Math.abs(sumK - rec[`dwell_${k}_ms`]) <= nVisits[k] + 1,
      `sum ${sumK} ms vs dwell ${rec[`dwell_${k}_ms`]} ms`);
  }

  // Attribute mapping from drawn text
  const amtBox = leftIsAmount ? 'L' : 'R', delBox = leftIsAmount ? 'R' : 'L';
  check(`dwell_LL_amount = dwell of box ${amtBox}`, rec.dwell_LL_amount_ms === rec[`dwell_${amtBox}_ms`],
    `box ${amtBox} "${disp[amtBox].text}": ${rec[`dwell_${amtBox}_ms`]} ms, saved ${rec.dwell_LL_amount_ms}`);
  check(`dwell_LL_delay = dwell of box ${delBox}`, rec.dwell_LL_delay_ms === rec[`dwell_${delBox}_ms`],
    `box ${delBox} "${disp[delBox].text}": ${rec[`dwell_${delBox}_ms`]} ms, saved ${rec.dwell_LL_delay_ms}`);

  const boxTable = {};
  for (const k of BOXES) {
    boxTable[k] = {
      contains: `${tr.boxInfo[k].option}_${tr.boxInfo[k].attr}`, text: disp[k].text,
      visits: rec[`visits_${k}`], dwell_saved_ms: rec[`dwell_${k}_ms`], dwell_timestamps_ms: toMs(fromVisits[k]),
    };
  }
  boxTable.OUT = { contains: '(outside boxes)', text: '', visits: '', dwell_saved_ms: rec.dwell_OUT_ms, dwell_timestamps_ms: '' };

  debugPrint(rec, checks, boxTable,
    `dwell LL_amt=${rec.dwell_LL_amount_ms} LL_del=${rec.dwell_LL_delay_ms} OUT=${rec.dwell_OUT_ms} ms`);
}

// ---------------- Between-trial Continue ----------------
function ContinueBegin() {
  return function () {
    contRect.setAutoDraw(true);
    contText.setAutoDraw(true);
    resetClick();
    return Scheduler.Event.NEXT;
  };
}
function ContinueEachFrame() {
  return function () {
    if (newClick(mouse) && contRect.contains(mouse)) return Scheduler.Event.NEXT;
    return Scheduler.Event.FLIP_REPEAT;
  };
}
function ContinueEnd() {
  return function () {
    contRect.setAutoDraw(false);
    contText.setAutoDraw(false);
    return Scheduler.Event.NEXT;
  };
}

// ======================================================================
// End
// ======================================================================
function EndRoutineBegin() {
  return function () {
    End_text.setAutoDraw(true);
    EndRect.setAutoDraw(true);
    EndText.setAutoDraw(true);
    resetClick();
    return Scheduler.Event.NEXT;
  };
}
function EndRoutineEachFrame() {
  return function () {
    if (newClick(mouse) && EndRect.contains(mouse)) return Scheduler.Event.NEXT;
    return Scheduler.Event.FLIP_REPEAT;
  };
}
function EndRoutineEnd() {
  return function () {
    End_text.setAutoDraw(false);
    EndRect.setAutoDraw(false);
    EndText.setAutoDraw(false);
    return Scheduler.Event.NEXT;
  };
}

// ======================================================================
// Quit
// ======================================================================
function quitPsychoJS(message, isCompleted) {
  // No extra nextEntry() here: every trial already writes its own row, and forcing one
  // here only added an empty row at the end of the data file.
  psychoJS.window.close();
  psychoJS.quit({ message, isCompleted });
  return Scheduler.Event.QUIT;
}