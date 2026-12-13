jest.unmock("expo-router");
jest.unmock("react-native-safe-area-context");

import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Stack, Tabs } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { PropsWithChildren } from "react";
import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";

import { AppBottomNavigation } from "../../src/components/AppBottomNavigation";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

let taskRouteMounts = 0;

function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

function AppLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={() => <AppBottomNavigation />}
      >
        <Tabs.Screen name="home" />
        <Tabs.Screen name="tasks" />
        <Tabs.Screen name="categories" />
        <Tabs.Screen name="more" />
      </Tabs>
    </View>
  );
}

function CategoriesLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

function TasksRoute() {
  const [draft, setDraft] = useState("");
  const [scrollPosition, setScrollPosition] = useState(0);

  useEffect(() => {
    taskRouteMounts += 1;
  }, []);

  return (
    <View testID="tasks-route">
      <Text>Tasks screen</Text>
      <TextInput
        testID="tasks-draft"
        accessibilityLabel="Task draft"
        value={draft}
        onChangeText={setDraft}
      />
      <ScrollView
        testID="tasks-scroll"
        onScroll={(event) =>
          setScrollPosition(event.nativeEvent.contentOffset.y)
        }
        scrollEventThrottle={16}
      >
        {Array.from({ length: 20 }, (_, index) => (
          <Text key={index}>Task row {index + 1}</Text>
        ))}
      </ScrollView>
      <Text testID="tasks-scroll-position">{scrollPosition}</Text>
    </View>
  );
}

function HomeRoute() {
  return <Text testID="home-route">Home screen</Text>;
}

function CategoriesRoute() {
  return <Text>Categories screen</Text>;
}

function MoreRoute() {
  return <Text>More screen</Text>;
}

const routerContext = {
  _layout: { default: RootLayout },
  "(app)/_layout": { default: AppLayout },
  "(app)/home": { default: HomeRoute },
  "(app)/more": { default: MoreRoute },
  "(app)/categories/_layout": { default: CategoriesLayout },
  "(app)/categories/index": { default: CategoriesRoute },
  "(app)/tasks/_layout": { default: CategoriesLayout },
  "(app)/tasks/index": { default: TasksRoute },
};

function TestProviders({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

describe("bottom navigation with the Expo Router test navigator", () => {
  beforeEach(() => {
    taskRouteMounts = 0;
  });

  it("returns to the existing tab route and retains its form and scroll state", async () => {
    const router = await renderRouter(routerContext, {
      initialUrl: "/tasks",
      wrapper: TestProviders,
    });

    await waitFor(() => expect(router.getPathname()).toBe("/tasks"));
    await fireEvent.changeText(screen.getByTestId("tasks-draft"), "keep this draft");
    await fireEvent.scroll(screen.getByTestId("tasks-scroll"), {
      nativeEvent: { contentOffset: { x: 0, y: 128 } },
    });

    await fireEvent.press(screen.getByTestId("app-tab-home"));
    await waitFor(() => expect(router.getPathname()).toBe("/home"));
    expect(screen.getByTestId("home-route")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("app-tab-tasks"));
    await waitFor(() => expect(router.getPathname()).toBe("/tasks"));
    expect(screen.getByTestId("tasks-draft").props.value).toBe("keep this draft");
    expect(screen.getByTestId("tasks-scroll-position").props.children).toBe(128);
    expect(taskRouteMounts).toBe(1);

    await fireEvent.press(screen.getByTestId("app-tab-tasks"));
    expect(router.getPathname()).toBe("/tasks");
    expect(screen.getByTestId("tasks-draft").props.value).toBe("keep this draft");
    expect(taskRouteMounts).toBe(1);
  });
});
