import { stageLabel } from "../lib/stages";
import type { Actions, Car, StageKey } from "../lib/types";
import {
  buildActions,
  buildCar,
  buildCustomer,
  buildSettings,
  buildSupplier,
  page,
} from "./builders";

export const CAR_ID = 1;
export const CAR_URL = `/cars/${CAR_ID}`;
export const CAR_DETAIL_PATH = "/cars/:id";

export const buildCarAt = (
  stage: StageKey,
  actions: Partial<Actions> = {},
  over: Partial<Car> = {},
): Car =>
  buildCar({
    stage,
    stage_label: stageLabel(stage),
    actions: buildActions({ next: null, ...actions }),
    ...over,
  });

export const carDetailRoutes = (car: Car = buildCar()): Record<string, unknown> => ({
  [`GET ${CAR_URL}`]: car,
  "GET /suppliers": page([buildSupplier()]),
  "GET /customers": page([buildCustomer()]),
  "GET /settings": buildSettings(),
});

export const carTabRoute = (tab: string) => ({
  route: `${CAR_URL}?tab=${tab}`,
  path: CAR_DETAIL_PATH,
});

export const buildFile = (name: string, type: string, sizeBytes?: number): File => {
  const file = new File(["content"], name, { type });
  if (sizeBytes !== undefined) Object.defineProperty(file, "size", { value: sizeBytes });
  return file;
};
