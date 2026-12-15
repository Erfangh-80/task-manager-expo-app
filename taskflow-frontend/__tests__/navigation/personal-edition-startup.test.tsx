jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Redirect: ({ href }: { href: string }) => React.createElement(Text, { testID: "app-startup-destination" }, href),
  };
});

import { render, screen } from "@testing-library/react-native";

import IndexScreen from "../../src/app/index";

describe("Personal Edition startup navigation", () => {
  it("redirects directly into the local app without an authentication route", async () => {
    await render(<IndexScreen />);
    expect(screen.getByTestId("app-startup-destination").props.children).toBe("/(app)/home");
  });
});
