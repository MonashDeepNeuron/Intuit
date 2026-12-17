import assert from "node:assert/strict";
import { test } from "node:test";
import { createClientUuid } from "./client-uuid.ts";
import { placePictures } from "./import.ts";
import { newFile, newPage } from "./pages.ts";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("uses native randomUUID with its original receiver when it is available", () => {
  const expected = "91567e08-0a10-4000-8000-bc546c346723";
  const source = {
    randomUUID() {
      assert.equal(this, source);
      return expected;
    },
    getRandomValues() {
      assert.fail("Native randomUUID should be preferred");
    },
  };
  assert.equal(createClientUuid(source), expected);
});

test("sets the RFC UUID version and variant bits when only getRandomValues is available", () => {
  const source = {
    getRandomValues(bytes: Uint8Array) {
      assert.equal(this, source);
      assert.equal(bytes.length, 16);
      return bytes.fill(0xff);
    },
  };
  assert.equal(createClientUuid(source), "ffffffff-ffff-4fff-bfff-ffffffffffff");
});

test("creates page, imported file and placed image IDs with HTTP-style Crypto", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  let next = 0;
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: (bytes: Uint8Array) => bytes.fill(++next) },
  });
  try {
    const picture = { href: "data:image/jpeg;base64,", w: 10, h: 10 };
    const page = newPage();
    const file = newFile("sample.jpg", false, [picture]);
    const [mark] = placePictures([picture], { x: 0, y: 0 }, { x0: 0, y0: 0, x1: 100, y1: 100 });
    const ids = [page.id, file.id, mark.id];
    for (const id of ids) assert.match(id, UUID_V4);
    assert.equal(new Set(ids).size, 3);
  } finally {
    Object.defineProperty(globalThis, "crypto", previous);
  }
});

test("fails explicitly when a cryptographic random source is unavailable", () => {
  assert.throws(() => createClientUuid({}), /Secure random numbers are unavailable/);
});
