// node --test tests/   (when a routine runs, picked or said)
import test from "node:test"; import assert from "node:assert/strict";
import { cronOf, daily, heard, planOf, spoken, timeOf } from "../mods/tern/when.js";
test("said in a sentence", () => {
  for (const [text, cron, rest] of [
    ["매일 아침 9시에 새 논문 찾아줘", "0 9 * * *", "새 논문 찾아줘"], ["평일 오후 6시 반에 커밋 정리", "30 18 * * 1-5", "커밋 정리"], ["매주 월요일 10시에 주간 정리", "0 10 * * 1", "주간 정리"],
    ["매일 저녁에 오늘 한 일 요약", "0 18 * * *", "오늘 한 일 요약"], ["매일 08:30 뉴스", "30 8 * * *", "뉴스"], ["매일 밤 11시 백업 확인", "0 23 * * *", "백업 확인"], ["매시간 서버 확인", "0 * * * *", "서버 확인"], ["주말 아침 운동 추천", "0 9 * * 0,6", "운동 추천"],
    ["Sum up commits every weekday at 6pm", "0 18 * * 1-5", "Sum up commits"], ["every morning, find papers", "0 9 * * *", "find papers"], ["check mail every day at 7:15", "15 7 * * *", "check mail"], ["every friday at 5pm write a report", "0 17 * * 5", "write a report"],
  ]) { const h = heard(text); assert.ok(h, text); assert.equal(cronOf(h.plan), cron, text); assert.equal(h.rest, rest); }
  for (const none of ["매일 쓰는 스크립트 고쳐줘", "매일경제 뉴스 정리", "daily report 양식 만들어줘", "9시 회의 준비", "fix the every-day bug", ""]) assert.equal(heard(none), null, none);
});
test("picked", () => {
  for (const cron of ["0 9 * * *", "30 18 * * 1-5", "0 10 * * 1", "5 8 * * 1,3,5", "0 * * * *", "0 9 1 * *", "*/30 * * * *"]) assert.equal(cronOf(planOf(cron)), cron);
  assert.equal(spoken("5 8 * * 1,3"), "Mon, Wed 08:05"); assert.equal(spoken("*/30 * * * *"), "Every 30 min"); assert.equal(spoken("0 9 1 * *"), "0 9 1 * *");
  assert.deepEqual(timeOf("9"), { h: 9, m: 0 }); assert.deepEqual(timeOf("3pm"), { h: 15, m: 0 }); assert.deepEqual(timeOf("밤 12시"), { h: 0, m: 0 }); assert.equal(timeOf("25:00"), null); assert.equal(timeOf("abc"), null);
  assert.throws(() => cronOf(daily(9, 0, [])));
});
