// bov_intertemporal.js — BOV (Both Options Visible) condition ONLY
// Intertemporal choice: constant default $25 today (smaller-sooner, SS)
// vs. a changing larger-later (LL) option read from questions.csv.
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
const CONDITION       = 'BOV';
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

const DEFAULT_OPT  = { amount: 25, delay: 0 };   // smaller-sooner, constant
const PRACTICE_OPT = { amount: 34, delay: 20 };  // practice LL option (not in the main set; not analysed)

// ROI layout (units = 'height', origin = centre; screen spans y = -0.5..0.5)
// 2x2 grid: columns 0.27 apart, rows 0.22 apart (rows identical to the AR files)
const LEFT_X   = -0.30;   // left column spans x = -0.465 .. -0.135
const RIGHT_X  =  0.30;   // right column spans x = 0.135 .. 0.465
const TOP_Y    =  0.35;   // top row spans y = 0.25 .. 0.45
const BOT_Y    = -0.07;   // bottom row spans y = -0.17 .. 0.03
const CHOICE_Y = -0.36;   // Left/Right buttons span y = -0.41 .. -0.31
const COVER_W  =  0.33;
const COVER_H  =  0.20;
const BTN_H    =  0.10;
const CONT_Y     = -0.4;     // Continue on instruction screens
// Continue between trials (and on the screens right before practice/main) sits at the
// CENTRE of the box layout, so the mouse starts every trial equidistant from the boxes
// and outside all of them.
const CONT_MID_Y = 0.14;     // midpoint between top row (0.25..0.45) and bottom row (-0.17..0.03)
const CONT_MID_W = 0.24;     // narrower than the gap between columns, so it never overlaps a box

// ======================================================================
// Experiment setup
// ======================================================================
const expName = 'intertemporal_BOV';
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
    `In each decision, you are choosing between ${D} and another option. ` +
    'Both options are hidden behind boxes on the screen.\n\n' +
    `${D} stays the same in every decision. It may appear on the left or the right.`, 5);

  screens.taskIns2 = makeScreen(
    'The information on the screen is hidden behind black boxes. Move your mouse over a box ' +
    'to reveal it; the box closes again when the mouse leaves it.', 5);

  screens.taskIns3 = makeScreen(
    'Click "Left" to choose the option on the left.\n' +
    'Click "Right" to choose the option on the right.', 5);

  screens.practiceIns = makeScreen(
    'Practice\n\n' +
    'You will now complete ONE practice question.\n' +
    'Hover over the black boxes to reveal the amount and the delay.\n' +
    'Then click the "Left" or "Right" button to choose.\n\n' +
    'Click "Continue" to start the practice.', 1, 0.035, { beforeTrial: true });

  screens.mainIns = makeScreen(
    'Practice is finished.\n\n' +
    'You are now moving on to the main task. The task is the same as the practice.\n\n' +
    'Remember: your choices may determine your bonus payment.', 1, 0.035, { beforeTrial: true });

  // ---------- Trial stimuli: 4 ROIs ----------
  const pos = { TL: [LEFT_X, TOP_Y], TR: [RIGHT_X, TOP_Y], BL: [LEFT_X, BOT_Y], BR: [RIGHT_X, BOT_Y] };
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
    win: psychoJS.window, width: COVER_W, height: BTN_H, pos: [LEFT_X, CHOICE_Y],
    fillColor: new util.Color('white'), lineColor: new util.Color('black'),
  });
  rightBtnRect = new visual.Rect({
    win: psychoJS.window, width: COVER_W, height: BTN_H, pos: [RIGHT_X, CHOICE_Y],
    fillColor: new util.Color('white'), lineColor: new util.Color('black'),
  });
  leftBtnText = new visual.TextStim({
    win: psychoJS.window, text: 'Left', font: 'Arial', pos: [LEFT_X, CHOICE_Y],
    height: 0.045, color: new util.Color('black'),
  });
  rightBtnText = new visual.TextStim({
    win: psychoJS.window, text: 'Right', font: 'Arial', pos: [RIGHT_X, CHOICE_Y],
    height: 0.045, color: new util.Color('black'),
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

  // Fully crossed counterbalancing: default side x attribute order
  layouts = balancedLayout(stimuli.length, [
    { defaultSide: 'left',  amountOnTop: 1 },
    { defaultSide: 'left',  amountOnTop: 0 },
    { defaultSide: 'right', amountOnTop: 1 },
    { defaultSide: 'right', amountOnTop: 0 },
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
// BOV trial
// ======================================================================
const BOXES = ['TL', 'TR', 'BL', 'BR'];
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
      layout = { defaultSide: 'left', amountOnTop: 1 };
      trialNum = 0;
    } else {
      mainIdx += 1;
      stim = stimuli[mainIdx];
      layout = layouts[mainIdx];
      trialNum = mainIdx + 1;
    }

    const SS = { id: 'SS', amount: DEFAULT_OPT.amount, delay: DEFAULT_OPT.delay };
    const LL = { id: 'LL', amount: stim.amount, delay: stim.delay };
    const leftOpt  = (layout.defaultSide === 'left') ? SS : LL;
    const rightOpt = (layout.defaultSide === 'left') ? LL : SS;

    // What each box contains: { option, attr, text }
    const topAttr = layout.amountOnTop ? 'amount' : 'delay';
    const botAttr = layout.amountOnTop ? 'delay' : 'amount';
    const cell = (opt, attr) => ({
      option: opt.id, attr,
      text: attr === 'amount' ? fmtAmount(opt.amount) : fmtDelay(opt.delay),
    });
    const boxInfo = {
      TL: cell(leftOpt, topAttr),  BL: cell(leftOpt, botAttr),
      TR: cell(rightOpt, topAttr), BR: cell(rightOpt, botAttr),
    };

    tr = {
      type, trialNum, stim, layout, leftOpt, rightOpt, boxInfo,
      prevT: 0, curAOI: 'OUT',
      dwell:  { TL: 0, TR: 0, BL: 0, BR: 0, OUT: 0 },
      visits: { TL: 0, TR: 0, BL: 0, BR: 0 },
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
        tr.choiceSide = 'left';  tr.choice = tr.leftOpt.id;  tr.rt = t;
      } else if (rightBtnRect.contains(mouse)) {
        tr.choiceSide = 'right'; tr.choice = tr.rightOpt.id; tr.rt = t;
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

    // dwell per attribute (SS/LL x amount/delay)
    const attrDwell = {}, attrVisits = {};
    for (const k of BOXES) {
      const lab = `${tr.boxInfo[k].option}_${tr.boxInfo[k].attr}`;
      attrDwell[lab] = toMs(tr.dwell[k]);
      attrVisits[lab] = tr.visits[k];
    }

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
    add('default_side', tr.layout.defaultSide);
    add('amount_on_top', tr.layout.amountOnTop);
    for (const k of BOXES) add(`text_${k}`, tr.boxInfo[k].text);

    add('choice_side', tr.choiceSide);
    add('choice', tr.choice);                         // 'LL' or 'SS'
    add('choice_LL', tr.choice === 'LL' ? 1 : 0);
    add('RT_ms', toMs(tr.rt));

    for (const k of BOXES) {
      add(`dwell_${k}_ms`, toMs(tr.dwell[k]));
      add(`visits_${k}`, tr.visits[k]);
    }
    add('dwell_OUT_ms', toMs(tr.dwell.OUT));
    for (const lab of ['LL_amount', 'LL_delay', 'SS_amount', 'SS_delay']) {
      add(`dwell_${lab}_ms`, attrDwell[lab]);
      add(`visits_${lab}`, attrVisits[lab]);
    }

    // order in which boxes were opened, and onset of each opening (ms from trial start)
    add('aoi_sequence', tr.seq.join(';'));
    add('aoi_attr_sequence', tr.seq.map((k) => `${tr.boxInfo[k].option}_${tr.boxInfo[k].attr}`).join(';'));
    add('aoi_onset_ms', tr.seqT.join(';'));
    // duration of each opening (ms), in the same order as aoi_sequence / aoi_onset_ms
    add('aoi_duration_ms', tr.visitLog.map((v) => toMs(v.end - v.start)).join(';'));

    if (DEBUG) debugReport(rec);
    psychoJS.experiment.nextEntry();
    return Scheduler.Event.NEXT;
  };
}

// ---------------- Debug: per-trial checks (BOV) ----------------
// Each check re-derives the answer from what was actually DRAWN on screen,
// independently of the code that wrote the data, and compares.
function debugReport(rec) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ check: name, ok: !!ok, detail });
  const ssTexts = [fmtAmount(DEFAULT_OPT.amount), fmtDelay(DEFAULT_OPT.delay)];
  const colOf = { left: ['TL', 'BL'], right: ['TR', 'BR'] };
  const isSSCol = (side) => colOf[side].every((k) => ssTexts.includes(disp[k].text));
  const ssSide = isSSCol('left') ? 'left' : 'right';
  const llSide = ssSide === 'left' ? 'right' : 'left';

  // Choice
  const clicked = colOf[rec.choice_side].map((k) => disp[k].text);
  const expChoice = isSSCol(rec.choice_side) ? 'SS' : 'LL';
  check('choice = option in clicked column', rec.choice === expChoice,
    `clicked ${rec.choice_side} column showing [${clicked.join(', ')}] -> expected ${expChoice}, saved ${rec.choice}`);
  check('choice_LL consistent', rec.choice_LL === (expChoice === 'LL' ? 1 : 0), `saved choice_LL=${rec.choice_LL}`);
  check('default_side = column showing $25 / today', rec.default_side === ssSide, `drawn on ${ssSide}, saved ${rec.default_side}`);
  check('RT > 0', rec.RT_ms > 0, `${rec.RT_ms} ms`);

  // Stimulus values
  const llTexts = colOf[llSide].map((k) => disp[k].text);
  check('LL_amount / LL_delay = drawn LL column',
    llTexts.includes(fmtAmount(rec.LL_amount)) && llTexts.includes(fmtDelay(rec.LL_delay)),
    `drawn [${llTexts.join(', ')}], saved $${rec.LL_amount} / ${rec.LL_delay} days`);
  const topIsAmount = disp.TL.text.startsWith('$');
  check('amount_on_top = drawn layout', rec.amount_on_top === (topIsAmount ? 1 : 0), `top row shows "${disp.TL.text}", saved ${rec.amount_on_top}`);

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

  // Attribute mapping: find each attribute's box from the drawn text, compare with saved attribute dwell
  const boxFor = (side, attr) => colOf[side].find((k) => disp[k].text.startsWith('$') === (attr === 'amount'));
  for (const [lab, side, attr] of [['LL_amount', llSide, 'amount'], ['LL_delay', llSide, 'delay'],
                                   ['SS_amount', ssSide, 'amount'], ['SS_delay', ssSide, 'delay']]) {
    const k = boxFor(side, attr);
    check(`dwell_${lab} = dwell of box ${k}`, rec[`dwell_${lab}_ms`] === rec[`dwell_${k}_ms`],
      `box ${k} "${disp[k].text}": ${rec[`dwell_${k}_ms`]} ms, saved dwell_${lab}_ms ${rec[`dwell_${lab}_ms`]}`);
  }

  const boxTable = {};
  for (const k of BOXES) {
    boxTable[k] = {
      contains: `${tr.boxInfo[k].option}_${tr.boxInfo[k].attr}`, text: disp[k].text,
      visits: rec[`visits_${k}`], dwell_saved_ms: rec[`dwell_${k}_ms`], dwell_timestamps_ms: toMs(fromVisits[k]),
    };
  }
  boxTable.OUT = { contains: '(outside boxes)', text: '', visits: '', dwell_saved_ms: rec.dwell_OUT_ms, dwell_timestamps_ms: '' };

  debugPrint(rec, checks, boxTable,
    `dwell LL_amt=${rec.dwell_LL_amount_ms} LL_del=${rec.dwell_LL_delay_ms} SS_amt=${rec.dwell_SS_amount_ms} SS_del=${rec.dwell_SS_delay_ms} OUT=${rec.dwell_OUT_ms} ms`);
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