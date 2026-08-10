import { describe, expect, it } from "vitest";
import {
  GANTT_LAYER_HEADER,
  GANTT_LAYER_HEADER_LEFT,
  GANTT_LAYER_MODAL,
} from "@/lib/gantt/layers";

describe("Gantt layer contract", () => {
  it("keeps modal surfaces above every sticky Gantt header layer", () => {
    expect(GANTT_LAYER_HEADER_LEFT).toBeGreaterThan(GANTT_LAYER_HEADER);
    expect(GANTT_LAYER_MODAL).toBeGreaterThan(GANTT_LAYER_HEADER_LEFT);
  });
});

