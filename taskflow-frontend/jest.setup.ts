// Keep API-client tests deterministic without requiring a device or live API.
process.env.EXPO_PUBLIC_API_BASE_URL = "http://localhost:3000";

const mockSecureStore = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "whenUnlockedThisDeviceOnly",
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

jest.mock("react-native-safe-area-context", () => {
  const React = jest.requireActual<typeof import("react")>("react");

  return {
    SafeAreaProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    SafeAreaView: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

const mockRouter = {
  replace: jest.fn(),
  push: jest.fn(),
  navigate: jest.fn(),
  back: jest.fn(),
};

let mockSearchParams: Record<string, string | string[]> = {};

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");

  const Stack = Object.assign(
    function Stack({ children }: { children?: React.ReactNode }) {
      return React.createElement(View, null, children);
    },
    { Screen: (_props: unknown) => null },
  );

  return {
    useRouter: () => mockRouter,
    useSegments: jest.fn(() => []),
    useLocalSearchParams: () => mockSearchParams,
    useFocusEffect: (callback: () => void | (() => void)) => {
      React.useEffect(callback, [callback]);
    },
    Redirect: (_props: { href: string }) => null,
    Stack,
    Link: ({ children }: { children?: React.ReactNode }) => children,
  };
});

beforeEach(() => {
  mockSecureStore.clear();
  mockSearchParams = {};
  mockRouter.replace.mockClear();
  mockRouter.push.mockClear();
  mockRouter.navigate.mockClear();
  mockRouter.back.mockClear();
});

(globalThis as { __routerMock?: typeof mockRouter }).__routerMock = mockRouter;
(globalThis as { __secureStore?: Map<string, string> }).__secureStore = mockSecureStore;
(globalThis as {
  __setSearchParams?: (params: Record<string, string | string[]>) => void;
}).__setSearchParams = (params) => {
  mockSearchParams = params;
};
