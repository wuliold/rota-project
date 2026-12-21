import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { analyze, composeThought, extractSubject, isTooSimilar, pickVaried, similarity } from "./thinking.ts";

describe("analyze", () => {
  it("recognises the kind of question being asked", () => {
    assert.equal(analyze("你觉得人为什么总是拖延？").kind, "why");
    assert.equal(analyze("周报到底该怎么写啊").kind, "how");
    assert.equal(analyze("该不该辞职").kind, "should");
    assert.equal(analyze("我最近好累").kind, "emotion");
    assert.equal(analyze("你好").kind, "greet");
  });

  it("pulls the subject out instead of echoing the whole sentence", () => {
    assert.equal(extractSubject("你觉得人为什么总是拖延？"), "拖延");
    assert.equal(extractSubject("周报到底该怎么写啊"), "周报");
    assert.equal(extractSubject("该不该辞职"), "辞职");
  });
});

describe("similarity", () => {
  it("flags near-duplicate lines so they don't get repeated", () => {
    assert.ok(similarity("因为一碰拖延，人就总想等一个准备好的时刻", "因为一碰拖延，人就总想等一个准备好了的时刻") > 0.8);
    assert.ok(isTooSimilar("因为一碰拖延，人就总想等一个准备好了的时刻", ["因为一碰拖延，人就总想等一个准备好的时刻"]));
    assert.ok(!isTooSimilar("先把周报拆成最小的一步", ["今天天气不错"]));
  });

  it("never repeats a recently used line when fresher ones exist", () => {
    const rng = () => 0;
    const picked = pickVaried(["A 方案", "B 方案"], ["A 方案"], rng);
    assert.equal(picked, "B 方案");
  });
});

describe("composeThought", () => {
  it("answers a question with content instead of repeating the question", () => {
    const lines = new Set<string>();
    for (let i = 0; i < 6; i += 1) {
      const line = composeThought({
        personaId: "deepseek",
        text: "你觉得人为什么总是拖延？",
        history: [],
        avoid: [...lines],
        rng: () => (i * 0.17) % 1,
      });
      if (line) lines.add(line);
    }
    assert.ok(lines.size >= 4, `expected varied replies, got ${[...lines].join(" / ")}`);
    for (const line of lines) {
      assert.ok(!line.includes("「你觉得人为什么总是拖延？」"), "should not parrot the whole question");
      assert.ok(line.includes("拖延"), "should stay on the subject");
    }
  });
});
