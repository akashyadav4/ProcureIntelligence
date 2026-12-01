import assert from "node:assert/strict";
import { test } from "node:test";
import { trackVoiceCommand, type Recognition } from "./pixie-voice";

function recognizer(): Recognition {
  return { lang: "", onaudiostart: null, onresult: null, onerror: null, onend: null, start() {}, stop() {}, abort() {} };
}

test("submits a final voice command once the microphone stops", () => {
  const session = recognizer();
  const commands: string[] = [];
  trackVoiceCommand(session, () => {}, (transcript) => commands.push(transcript));
  session.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Show timeline" }], { isFinal: false })] });
  session.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "  Show the timeline  " }], { isFinal: true })] });
  assert.deepEqual(commands, []);
  const end = session.onend;
  end?.();
  end?.();
  assert.deepEqual(commands, ["Show the timeline"]);
});

test("cancels without submitting and reports denied microphone access", () => {
  const session = recognizer();
  let aborted = false;
  session.abort = () => { aborted = true; };
  const { cancel } = trackVoiceCommand(session, () => {}, () => assert.fail("Cancelled command"));
  const end = session.onend;
  cancel();
  end?.();
  assert.equal(aborted, true);

  let failure = "";
  trackVoiceCommand(session, () => {}, (transcript, error) => {
    assert.equal(transcript, "");
    failure = error ?? "";
  });
  session.onerror?.({ error: "not-allowed" });
  session.onend?.();
  assert.equal(failure, "not-allowed");
});

test("falls back when a stop request never receives an end event", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const session = recognizer();
  let stopped = 0;
  let aborted = 0;
  session.stop = () => { stopped++; };
  session.abort = () => { aborted++; };
  const commands: string[] = [];
  const capture = trackVoiceCommand(session, () => {}, (transcript) => commands.push(transcript));

  capture.finish();
  capture.finish();
  assert.equal(stopped, 1);
  assert.equal(aborted, 0);
  session.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Show the timeline" }], { isFinal: true })] });
  const lateEnd = session.onend;
  mock.timers.runAll();
  lateEnd?.();
  assert.equal(aborted, 1);
  assert.deepEqual(commands, ["Show the timeline"]);
});

test("reports a startup failure when the browser ends before microphone capture", () => {
  const session = recognizer();
  const errors: (string | undefined)[] = [];
  const capture = trackVoiceCommand(session, () => assert.fail("Microphone never opened"),
    (_transcript, error) => errors.push(error));
  capture.start();
  session.onend?.();
  assert.deepEqual(errors, ["not-started"]);
});

test("waits for microphone capture and clears the startup timeout when it opens", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const session = recognizer();
  let started = false;
  let aborted = false;
  session.abort = () => { aborted = true; };
  const capture = trackVoiceCommand(session, () => { started = true; }, () => assert.fail("Capture ended early"));
  capture.start();
  assert.equal(started, false);
  session.onaudiostart?.();
  mock.timers.runAll();
  assert.equal(started, true);
  assert.equal(aborted, false);
  capture.cancel();
  assert.equal(aborted, true);
});

test("releases an unanswered microphone request", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const session = recognizer();
  let aborted = false;
  let failure: string | undefined;
  session.abort = () => { aborted = true; };
  const capture = trackVoiceCommand(session, () => assert.fail("Microphone never opened"),
    (_transcript, error) => { failure = error; });
  capture.start();
  mock.timers.runAll();
  assert.equal(aborted, true);
  assert.equal(failure, "start-timeout");
});
