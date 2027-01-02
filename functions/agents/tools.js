"use strict";

const MAX_EXPRESSION_LENGTH = 200;

export const TOOL_REGISTRY = Object.freeze({
  "math.calculate": {
    description: "Safely calculate a mathematical expression.",
    permission: "math",
    parameters: ["expression"]
  },
  "text.count": {
    description: "Count characters, words and lines in text.",
    permission: "text",
    parameters: ["text"]
  },
  "text.uppercase": {
    description: "Convert text to uppercase.",
    permission: "text",
    parameters: ["text"]
  }
});

function calculate(expression) {
  if (
    typeof expression !== "string" ||
    !expression.trim() ||
    expression.length > MAX_EXPRESSION_LENGTH
  ) {
    throw new Error("INVALID_EXPRESSION");
  }

  const tokens = expression.match(
    /\d+(?:\.\d+)?|[()+\-*/%^]/g
  );

  if (!tokens || tokens.join("") !== expression.replace(/\s/g, "")) {
    throw new Error("INVALID_EXPRESSION");
  }

  let index = 0;

  function primary() {
    const token = tokens[index++];

    if (token === "+") return primary();
    if (token === "-") return -primary();

    if (token === "(") {
      const value = addSub();
      if (tokens[index++] !== ")") {
        throw new Error("INVALID_EXPRESSION");
      }
      return value;
    }

    if (!token || !/^\d+(?:\.\d+)?$/.test(token)) {
      throw new Error("INVALID_EXPRESSION");
    }

    return Number(token);
  }

  function power() {
    const left = primary();

    if (tokens[index] === "^") {
      index++;
      const exponent = power();

      if (Math.abs(exponent) > 1000) {
        throw new Error("EXPONENT_OUT_OF_RANGE");
      }

      return left ** exponent;
    }

    return left;
  }

  function multiplyDivide() {
    let value = power();

    while (["*", "/", "%"].includes(tokens[index])) {
      const operator = tokens[index++];
      const right = power();

      if (
        (operator === "/" || operator === "%") &&
        right === 0
      ) {
        throw new Error("DIVISION_BY_ZERO");
      }

      if (operator === "*") value *= right;
      if (operator === "/") value /= right;
      if (operator === "%") value %= right;
    }

    return value;
  }

  function addSub() {
    let value = multiplyDivide();

    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++];
      const right = multiplyDivide();
      value = operator === "+" ? value + right : value - right;
    }

    return value;
  }

  const result = addSub();

  if (index !== tokens.length || !Number.isFinite(result)) {
    throw new Error("INVALID_RESULT");
  }

  return result;
}

export function executeTool(name, args = {}) {
  const definition = TOOL_REGISTRY[name];

  if (!definition) {
    throw new Error("TOOL_NOT_ALLOWED");
  }

  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    Object.keys(args).length !== definition.parameters.length ||
    !definition.parameters.every(key =>
      Object.prototype.hasOwnProperty.call(args, key)
    )
  ) {
    throw new Error("INVALID_TOOL_ARGUMENTS");
  }

  switch (name) {
    case "math.calculate":
      return {
        tool: name,
        result: calculate(args.expression)
      };

    case "text.count": {
      if (typeof args.text !== "string" || args.text.length > 10000) {
        throw new Error("INVALID_TEXT");
      }

      return {
        tool: name,
        characters: args.text.length,
        words: args.text.trim() ? args.text.trim().split(/\s+/).length : 0,
        lines: args.text.length ? args.text.split(/\r\n|\r|\n/).length : 0
      };
    }

    case "text.uppercase":
      if (typeof args.text !== "string" || args.text.length > 10000) {
        throw new Error("INVALID_TEXT");
      }

      return {
        tool: name,
        result: args.text.toUpperCase()
      };

    default:
      throw new Error("TOOL_NOT_ALLOWED");
  }
}
