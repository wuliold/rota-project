import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { asInput, nameMapFor, parseLines, promptFor } from "./group-prompt.ts";

describe("asInput", () => {
  it("keeps builtin members and drops unknown ids", () => {
    const input = asInput({
      groupName: " 测试群 ",
      memberIds: ["deepseek", "kimi", "ghost-id"],
      mentionIds: ["kimi", "nobody"],
      history: [{ who: "user", text: "在吗" }],
      text: "  你好  ",
      stickers: true,
    });
    assert.equal(input.groupName, "测试群");
    assert.deepEqual(input.memberIds, ["deepseek", "kimi"]);
    assert.deepEqual(input.mentionIds, ["kimi"]);
    assert.equal(input.text, "你好");
    assert.equal(input.stickers, true);
  });

  it("accepts custom apps only when declared with a name", () => {
    const input = asInput({
      groupName: "g",
      memberIds: ["custom-1", "custom-2"],
      mentionIds: [],
      history: [],
      text: "hi",
      apps: [{ id: "custom-1", name: "小助手", voice: "爱吐槽" }],
    });
    assert.deepEqual(input.memberIds, ["custom-1"]);
    assert.equal(input.apps.length, 1);
  });
});

describe("promptFor", () => {
  it("puts thinking + no-repeat rules and the roster in the system prompt", () => {
    const input = asInput({
      groupName: "早八群",
      memberIds: ["deepseek", "kimi"],
      mentionIds: [],
      history: [{ who: "deepseek", text: "我先说" }],
      text: "你觉得人为什么总是拖延？",
    });
    const { system, user } = promptFor(input);
    assert.match(system, /先想清楚用户这句话到底在问什么/);
    assert.match(system, /严禁重复/);
    assert.match(system, /- deepseek/);
    assert.match(system, /- kimi/);
    assert.match(system, /只输出 JSON/);
    assert.match(user, /你觉得人为什么总是拖延/);
  });
});

describe("parseLines", () => {
  const names = nameMapFor([]);
  const allowed = new Set(["deepseek", "kimi"]);

  it("parses model JSON and maps names to ids", () => {
    const raw = '```json\n{"lines":[{"who":"Kimi","text":"拖延就是怕做不好"},{"who":"deepseek","text":"","sticker":"无语"}]}\n```';
    const lines = parseLines(raw, allowed as never, [], names);
    assert.equal(lines?.length, 2);
    assert.equal(lines?.[0]?.who, "kimi");
    assert.equal(lines?.[1]?.sticker?.query, "无语");
  });

  it("drops lines from members not in the group and caps at three", () => {
    const raw = JSON.stringify({
      lines: [
        { who: "grok", text: "不在群里" },
        { who: "kimi", text: "一" },
        { who: "deepseek", text: "二" },
        { who: "kimi", text: "三" },
        { who: "deepseek", text: "四" },
      ],
    });
    const lines = parseLines(raw, allowed as never, [], names);
    assert.equal(lines?.length, 3);
    assert.ok(lines?.every((line) => line.who !== "grok"));
  });

  it("returns null for garbage output", () => {
    assert.equal(parseLines("今天天气不错", allowed as never, [], names), null);
    assert.equal(parseLines('{"lines":[]}', allowed as never, [], names), null);
  });
});
