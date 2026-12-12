import { createDashboardApi } from "../../src/features/dashboard/api/dashboard-api";
import type { DashboardSummary } from "../../src/features/dashboard/types";

const request = jest.fn();

beforeEach(() => {
  request.mockReset();
});

describe("dashboard API", () => {
  it("requests the authenticated summary without a client-supplied owner", async () => {
    const summary: DashboardSummary = {
      total: 8,
      completed: 3,
      pending: 5,
      today: 2,
      overdue: 1,
      todayTasks: [],
    };
    const controller = new AbortController();
    request.mockResolvedValue(summary);
    const api = createDashboardApi(request);

    await expect(api.getSummary(controller.signal)).resolves.toBe(summary);

    expect(request).toHaveBeenCalledWith("/api/v1/dashboard/summary", {
      signal: controller.signal,
    });
  });
});
