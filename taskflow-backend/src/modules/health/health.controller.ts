import type { RequestHandler } from "express";

import { getDatabaseHealthStatus, getHealthStatus } from "./health.service";

export const getHealth: RequestHandler = (_request, response) => {
  response.status(200).json(getHealthStatus());
};

export const getDatabaseHealth: RequestHandler = async (_request, response) => {
  const health = await getDatabaseHealthStatus();
  response.status(health.database === "up" ? 200 : 503).json(health);
};
