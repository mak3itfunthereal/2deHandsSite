import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type {
  ConsentPreferences,
  Account,
  AuthSession,
  Category,
  Conversation,
  LocationPreference,
  ListingReportReason,
  Page,
  Product,
  UserProfile,
} from "./types";
import {
  categories as defaultCategories,
  distanceBetween,
  initialConversations,
  loadStoredLocation,
  locations,
  products as defaultProducts,
} from "./utils/marketplace";
import { CookieConsent, Footer, Header, Icon, MobileNav } from "./components/ui";
import { api, rawApiClient } from "./api";
import { ApiError } from "./api/client";
import { clearSession, getStoredSession, saveSession, SESSION_KEY } from "./api/session";
import HomePage from "./pages/HomePage";
const SearchPage = lazy(() => import("./pages/SearchPage"));
const DetailPage = lazy(() => import("./pages/DetailPage"));
const ChatPage = lazy(() => import("./pages/ChatPage"));
const SellPage = lazy(() => import("./pages/SellPage"));
const AccountPage = lazy(() => import("./pages/AccountPage"));
const MyAdsPage = lazy(() => import("./pages/MyAdsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const PasswordRecoveryPage = lazy(() => import("./pages/PasswordRecoveryPage"));
import { loadFavorites, saveFavorites } from "./api/favorites";
import { cityAt } from "./api/location";
import { RADIUS_DEFAULT } from "./utils/location";

function loadStoredFavorites(): Set<number> {
  return new Set(loadFavorites());
}

function loadStoredTheme(): boolean {
  try {
    const stored = window.localStorage.getItem("bidzaar-theme");
    if (stored != null) return stored === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

function parseHash(): {
  page: Page;
  productId?: number;
  query?: string;
  category?: string;
  convId?: string;
} {
  if (window.location.pathname === "/reset-password") return { page: "reset-password" };
  const hash = window.location.hash.replace(/^#\/?/, "");
  if (!hash) return { page: "home" };

  const [path, search] = hash.split("?");
  const params = new URLSearchParams(search || "");
  const query = params.get("q") || undefined;
  const category = params.get("cat") || undefined;

  if (path.startsWith("product/")) {
    const id = Number(path.replace("product/", ""));
    return { page: "detail", productId: isNaN(id) ? 1 : id };
  }
  if (path.startsWith("chat/")) {
    const convId = path.replace("chat/", "");
    return { page: "chat", convId };
  }

  const validPages: Page[] = [
    "home",
    "search",
    "detail",
    "chat",
    "sell",
    "account",
    "my-ads",
    "settings",
    "login",
    "register",
    "forgot-password",
    "reset-password",
  ];
  const matched = validPages.find((p) => p === path);
  return {
    page: matched || "home",
    query,
    category,
  };
}

export default function App() {
  const initialRoute = useMemo(parseHash, []);

  const [page, setPageState] = useState<Page>(initialRoute.page);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(
    initialRoute.productId ?? 1,
  );
  const [searchQuery, setSearchQuery] = useState<string>(initialRoute.query || "");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(
    initialRoute.category || null,
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialRoute.convId || null,
  );

  const [productsList, setProductsList] = useState<Product[]>(defaultProducts);
  const [categoriesList, setCategoriesList] = useState<Category[]>(defaultCategories);
  const [conversationsList, setConversationsList] =
    useState<Conversation[]>(initialConversations);

  const [dark, setDark] = useState<boolean>(loadStoredTheme);
  const [session, setSession] = useState<AuthSession | null>(getStoredSession);
  const [account, setAccount] = useState<Account | null>(null);
  const [authLoading, setAuthLoading] = useState(() => session !== null);
  const [authError, setAuthError] = useState("");
  const [user, setUser] = useState<UserProfile>({ firstName: "", lastName: "", email: "" });
  const [profileLoading, setProfileLoading] = useState(() => session !== null);
  const [profileError, setProfileError] = useState("");
  const [profileRetry, setProfileRetry] = useState(0);
  const [resetToken, setResetToken] = useState<string | null>(() => {
    if (window.location.pathname === "/reset-password") {
      return new URLSearchParams(window.location.search).get("token");
    }
    return typeof window.history.state?.resetToken === "string" ? window.history.state.resetToken : null;
  });
  const [location, setLocation] = useState<LocationPreference>(loadStoredLocation);
  const [favorites, setFavorites] = useState<Set<number>>(loadStoredFavorites);
  const [notice, setNotice] = useState("");
  // Draft the seller wants to continue (set from My listings > Drafts)
  const [draftToResume, setDraftToResume] = useState<string | null>(null);
  const [showConsent, setShowConsent] = useState(
    () => !document.cookie.includes("bidzaar_cookie_consent="),
  );
  const loggedIn = account !== null && session !== null && !authLoading;

  useEffect(() => {
    window.localStorage.removeItem("bidzaar-auth");
    window.localStorage.removeItem("bidzaar-user");
    if (window.location.pathname === "/reset-password") {
      window.history.replaceState({ resetToken }, "", "/#/reset-password");
    }
  }, [resetToken]);

  useEffect(() => {
    if (!session) {
      setAccount(null);
      setUser({ firstName: "", lastName: "", email: "" });
      setProfileLoading(false);
      setProfileError("");
      setAuthLoading(false);
      return;
    }
    let active = true;
    setAuthLoading(true);
    setAuthError("");
    setProfileLoading(true);
    setProfileError("");
    rawApiClient.getCurrentAccount(session.token).then((current) => {
      if (!active) return;
      setAccount(current);
      setUser({
        firstName: current.username,
        lastName: "",
        email: current.email,
        identityVerificationStatus: current.identityVerificationStatus,
        identityDocumentUploadEnabled: current.identityDocumentUploadEnabled,
      });
      setAuthLoading(false);
      void rawApiClient.getUserProfile().then((profile) => {
        if (active) setUser(profile);
      }).catch(() => {
        if (active) setProfileError("Unable to load your profile. The profile API may not be available yet.");
      }).finally(() => {
        if (active) setProfileLoading(false);
      });
    }).catch((err: unknown) => {
      if (!active) return;
      setAccount(null);
      setProfileLoading(false);
      setAuthLoading(false);
      if (err instanceof ApiError && err.status === 401) {
        const stored = getStoredSession();
        if (stored && stored.token !== session.token) {
          setSession(stored);
        } else {
          clearSession();
          setSession(null);
          setAuthError("Your session has expired. Please log in again.");
        }
      } else {
        setAuthError("Unable to verify your session. Check your connection and reload the page.");
      }
    });
    const remaining = Date.parse(session.expiresAt) - Date.now();
    const timer = window.setTimeout(() => {
      const stored = getStoredSession();
      if (stored && stored.token !== session.token) {
        setSession(stored);
      } else {
        clearSession();
        setSession(null);
        setAuthError("Your session has expired. Please log in again.");
      }
    }, Math.max(0, Math.min(remaining, 2147483647)));
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session, profileRetry]);

  useEffect(() => {
    const handleUnauthorized = (event: Event) => {
      if (event instanceof CustomEvent && session?.token === event.detail &&
          getStoredSession()?.token === event.detail) {
        clearSession();
        setSession(null);
        setAuthError("Your session has expired. Please log in again.");
      }
    };
    window.addEventListener("bidzaar-unauthorized", handleUnauthorized);
    return () => window.removeEventListener("bidzaar-unauthorized", handleUnauthorized);
  }, [session]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === SESSION_KEY || event.key === null) {
        const stored = getStoredSession();
        setAccount(null);
        setAuthLoading(stored !== null);
        setSession(stored);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Fetch initial listings from API / Local Storage cache
  useEffect(() => {
    void api.getCategories().then(setCategoriesList).catch(() => setCategoriesList(defaultCategories));
    void api.getProducts().then(setProductsList).catch(() => setNotice("Unable to load listings."));
  }, []);

  // Reload conversations for the active account whenever authentication state changes
  useEffect(() => {
    if (authLoading) return;
    if (!loggedIn) {
      setConversationsList(initialConversations);
      return;
    }
    void api.getConversations().then(setConversationsList).catch(() => setNotice("Unable to load conversations."));
  }, [account?.id, loggedIn, authLoading]);

  // Poll active conversations in real time while the chat page is open
  useEffect(() => {
    if (page !== "chat" || !loggedIn) return;
    const timer = window.setInterval(() => {
      void api.getConversations().then(setConversationsList).catch(() => {});
    }, 4500);
    return () => window.clearInterval(timer);
  }, [page, loggedIn]);

  // Sync hash routing with browser history (back/forward support)
  useEffect(() => {
    const handleHashChange = () => {
      const route = parseHash();
      setPageState(route.page);
      if (route.productId != null) setSelectedProductId(route.productId);
      if (route.query != null) setSearchQuery(route.query);
      if (route.category != null) setSelectedCategory(route.category);
      if (route.convId != null) setActiveConversationId(route.convId);
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const setPage = (
    newPage: Page,
    options?: { productId?: number; query?: string; category?: string; convId?: string },
  ) => {
    setPageState(newPage);
    if (options?.productId != null) setSelectedProductId(options.productId);
    if (options?.query != null) setSearchQuery(options.query);
    if (options?.category !== undefined) setSelectedCategory(options.category);
    if (options?.convId != null) setActiveConversationId(options.convId);

    // Update browser URL hash
    let hashTarget = `#/${newPage === "home" ? "" : newPage}`;
    if (newPage === "detail" && (options?.productId || selectedProductId)) {
      hashTarget = `#/product/${options?.productId || selectedProductId}`;
    } else if (newPage === "chat" && (options?.convId || activeConversationId)) {
      hashTarget = `#/chat/${options?.convId || activeConversationId}`;
    } else if (newPage === "search") {
      const searchParams = new URLSearchParams();
      const q = options?.query ?? searchQuery;
      const cat = options?.category ?? selectedCategory;
      if (q) searchParams.set("q", q);
      if (cat) searchParams.set("cat", cat);
      const str = searchParams.toString();
      if (str) hashTarget = `#/search?${str}`;
    }

    if (window.location.hash !== hashTarget) {
      window.location.hash = hashTarget;
    }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    window.localStorage.setItem("bidzaar-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    const titles: Record<Page, string> = {
      home: "Bidzaar — Buy and sell second-hand, consciously",
      search: searchQuery
        ? `Search “${searchQuery}” — Bidzaar`
        : selectedCategory
          ? `${selectedCategory} — Bidzaar`
          : "Discover listings — Bidzaar",
      detail: (() => {
        const prod = productsList.find((p) => p.id === selectedProductId);
        return prod ? `${prod.title} — Bidzaar` : "Listing details — Bidzaar";
      })(),
      chat: "Messages — Bidzaar",
      sell: "Post a listing — Bidzaar",
      account: "My profile — Bidzaar",
      "my-ads": "My listings — Bidzaar",
      settings: "Settings — Bidzaar",
      login: "Log in — Bidzaar",
      register: "Create an account — Bidzaar",
      "forgot-password": "Forgot password — Bidzaar",
      "reset-password": "Reset password — Bidzaar",
    };
    document.title = titles[page] || "Bidzaar";
  }, [page, searchQuery, selectedCategory, selectedProductId, productsList]);

  useEffect(() => {
    window.localStorage.setItem("bidzaar-location", JSON.stringify(location));
  }, [location]);

  useEffect(() => {
    saveFavorites(favorites);
  }, [favorites]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, selectedProductId]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const toggle = (id: number) =>
    setFavorites((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const saveConsent = (preferences: ConsentPreferences) => {
    const value = preferences.personalization || preferences.location ? "custom" : "necessary";
    document.cookie = `bidzaar_cookie_consent=${value}; Max-Age=31536000; Path=/; SameSite=Lax`;
    window.localStorage.setItem("bidzaar-consent", JSON.stringify(preferences));
    setShowConsent(false);
    if (!preferences.location) {
      setNotice(`Cookie preferences saved. Your location remains ${location.city}.`);
      return;
    }
    if (!navigator.geolocation) {
      setNotice("Location is unavailable. Choose a city and distance manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const coordinates = { lat: coords.latitude, lon: coords.longitude };
        const nearest = locations.reduce((best, candidate) =>
          distanceBetween(coordinates, candidate) < distanceBetween(coordinates, best)
            ? candidate
            : best,
        );
        // Use the real town name from PDOK; fall back to the nearest known city
        const city = (await cityAt(coordinates.lat, coordinates.lon).catch(() => null)) || nearest.city;
        setLocation({
          city,
          postcode: "GPS",
          lat: coordinates.lat,
          lon: coordinates.lon,
          radius: RADIUS_DEFAULT,
        });
        setNotice(`Location found. You will now see listings within ${RADIUS_DEFAULT} km of ${city}.`);
      },
      () => {
        setNotice("No location access. Choose your city manually using the location button.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  };

  const handleCreateProduct = async (newProduct: Omit<Product, "id">) => {
    const created = await api.createProduct(newProduct);
    setProductsList((prev) => [created, ...prev]);
    setSelectedProductId(created.id);
    setNotice("Your listing has been posted successfully!");
    return created;
  };

  const handleDeleteProduct = async (id: number) => {
    try {
      await api.deleteProduct(id);
      setProductsList((prev) => prev.filter((p) => p.id !== id));
      setNotice("Listing deleted.");
    } catch {
      setNotice("Unable to delete the listing.");
    }
  };

  const handleUpdateProduct = async (updated: Product) => {
    const saved = await api.updateProduct(updated);
    setProductsList((prev) =>
      prev.map((p) => (p.id === saved.id ? saved : p)),
    );
    setNotice("Listing updated successfully.");
  };

  const handleProductStatusChange = async (
    productId: number,
    status: "active" | "reserved" | "sold",
  ) => {
    const saved = await api.updateProductStatus(productId, status);
    if (saved) {
      setProductsList((prev) =>
        prev.map((p) => (p.id === productId ? saved : p)),
      );
    }
    setNotice(
      status === "sold"
        ? "Listing marked as sold."
        : status === "reserved"
          ? "Listing reserved."
          : "Listing is active again.",
    );
  };

  const markProductSold = (productId: number) => {
    const product = productsList.find((item) => item.id === productId);
    if (product) {
      api.cacheProductLocally({ ...product, adStatus: "sold" });
    }
    setProductsList((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, adStatus: "sold" } : item)),
    );
  };

  const handleBuyProduct = async (productId: number) => {
    try {
      const order = await rawApiClient.createOrder(productId);
      markProductSold(productId);
      setNotice("Order placed. The listing has been marked as sold.");
      return order;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        markProductSold(productId);
        setNotice("This listing has already been sold.");
      }
      throw error;
    }
  };

  const handleSubmitReview = () => {
    setNotice("Thank you for reviewing the seller.");
  };

  const handleReportListing = async (listingId: number, reason: ListingReportReason) => {
    await rawApiClient.createListingReport(listingId, reason);
  };

  const handleAddBid = async (
    productId: number,
    bid: { id: string; bidderName: string; amount: number; time: string; maxAmount?: number },
  ) => {
    if (!loggedIn) {
      setPage("login");
      return;
    }
    try {
      const saved = await api.addBid(productId, bid.amount, bid.bidderName, bid.maxAmount);
      if (saved?.autoBidTriggered) {
        const refreshed = await api.getProductById(productId);
        if (refreshed) {
          setProductsList((prev) => prev.map((p) => (p.id === productId ? refreshed : p)));
        }
        setNotice(
          `Auto-bid adjusted the leading bid to €${saved.leadingBidAmount ?? saved.amount}.`,
        );
        return;
      }
      const savedBid = saved
        ? {
            id: saved.id,
            bidderName: saved.bidderName,
            amount: saved.amount,
            time: saved.time,
            status: saved.status as "active" | "pending" | "accepted" | "rejected" | "declined" | "retracted" | undefined,
            outbidNotificationSent: saved.outbidNotificationSent,
          }
        : bid;
      setProductsList((prev) =>
        prev.map((p) => {
          if (p.id !== productId) return p;
          const nextBids = [savedBid, ...(p.bids || [])].sort((a, b) => b.amount - a.amount);
          return { ...p, bids: nextBids };
        }),
      );
      if (saved?.outbidNotificationSent) {
        setNotice("Bid placed! The previous highest bidder has been notified by email.");
      }
    } catch {
      setNotice("Unable to place bid right now.");
    }
  };

  const handleStartChat = async (product: Product, initialMsg?: string) => {
    if (!loggedIn) {
      setPage("login");
      return;
    }
    try {
      const conversation = await api.startOrGetConversation(product);
      if (initialMsg) {
        const match = initialMsg.match(/I offer €\s*(\d+(?:[.,]\d{1,2})?)/i);
        const offerAmount = match ? Number(match[1].replace(",", ".")) : undefined;
        await api.sendMessage(conversation.id, initialMsg, "me", offerAmount);
      }
      const allConvs = await api.getConversations();
      setConversationsList(allConvs);
      setActiveConversationId(conversation.id);
      setPage("chat", { convId: conversation.id });
    } catch {
      setNotice("Unable to start the conversation.");
    }
  };

  const handleSendMessage = async (convId: string, text: string) => {
    try {
      const match = text.match(/I offer €\s*(\d+(?:[.,]\d{1,2})?)/i);
      const offerAmount = match ? Number(match[1].replace(",", ".")) : undefined;
      await api.sendMessage(convId, text, "me", offerAmount);
      const updated = await api.getConversations();
      setConversationsList(updated);
    } catch {
      setNotice("Unable to send the message.");
    }
  };

  const handleAcceptOffer = async (convId: string, amount?: number) => {
    try {
      const updated = await api.updateOfferStatus(convId, "accepted", amount);
      const allConvs = await api.getConversations();
      setConversationsList(allConvs);
      const refreshedProducts = await api.getProducts();
      setProductsList(refreshedProducts);
      if (updated?.acceptedPrice != null) {
        setNotice(`Offer of €${updated.acceptedPrice} accepted and locked in the database.`);
      }
    } catch {
      setNotice("Unable to accept offer right now.");
    }
  };

  const handleRejectOffer = async (convId: string, amount?: number) => {
    try {
      await api.updateOfferStatus(convId, "rejected", amount);
      const allConvs = await api.getConversations();
      setConversationsList(allConvs);
      setNotice("Offer declined.");
    } catch {
      setNotice("Unable to decline offer right now.");
    }
  };

  const handleSelectProduct = (productId: number) => {
    setSelectedProductId(productId);
    setPage("detail", { productId });
  };

  const handleHeaderSearch = (query: string) => {
    setSearchQuery(query);
    setPage("search", { query });
  };

  const handleHeaderCategorySelect = (category: string) => {
    setSelectedCategory(category);
    setSearchQuery("");
    setPage("search", { category, query: "" });
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setAccount(null);
    setUser({ firstName: "", lastName: "", email: "" });
    setAuthError("");
    setPage("home");
    setNotice("You have been logged out.");
  };

  const handleLogin = async (email: string, password: string) => {
    const nextSession = await rawApiClient.login(email, password);
    const current = await rawApiClient.getCurrentAccount(nextSession.token);
    saveSession(nextSession);
    setUser({
      firstName: current.username,
      lastName: "",
      email: current.email,
      identityVerificationStatus: current.identityVerificationStatus,
      identityDocumentUploadEnabled: current.identityDocumentUploadEnabled,
    });
    setProfileLoading(true);
    setProfileError("");
    setAccount(current);
    setAuthError("");
    setSession(nextSession);
    setPage("account");
  };

  const handleSaveProfile = async (profile: UserProfile) => {
    if (!session || getStoredSession()?.token !== session.token) {
      throw new Error("Your session has expired. Please log in again.");
    }
    const updated = await rawApiClient.updateUserProfile(profile);
    if (getStoredSession()?.token !== session.token) {
      throw new Error("Your session changed. Please reload your profile.");
    }
    setUser(updated);
  };

  const content = useMemo(() => {
    if (["account", "settings", "my-ads", "sell", "chat"].includes(page) && !loggedIn) {
      if (authLoading) return <main className="shell"><p>Checking your session...</p></main>;
      return (
        <>
          {authError && <p role="alert" className="shell">{authError}</p>}
          <LoginPage onLogin={handleLogin} setPage={setPage} />
        </>
      );
    }
    if (page === "search")
      return (
        <SearchPage
          setPage={setPage}
          favorites={favorites}
          toggle={toggle}
          location={location}
          onLocationChange={setLocation}
          initialQuery={searchQuery}
          initialCategory={selectedCategory}
          products={productsList}
          categories={categoriesList}
          onSelectProduct={handleSelectProduct}
        />
      );
    if (page === "detail")
      return (
        <DetailPage
          setPage={setPage}
          productId={selectedProductId}
          products={productsList}
          favorite={selectedProductId != null && favorites.has(selectedProductId)}
          toggle={() => selectedProductId != null && toggle(selectedProductId)}
          onStartChat={handleStartChat}
          onSelectProduct={handleSelectProduct}
          onBuyProduct={handleBuyProduct}
          onAddBid={handleAddBid}
          onSubmitReview={handleSubmitReview}
          isLoggedIn={loggedIn}
          onReportListing={handleReportListing}
        />
      );
    if (page === "chat")
      return (
        <ChatPage
          setPage={setPage}
          conversations={conversationsList}
          activeConversationId={activeConversationId}
          onSelectConversation={setActiveConversationId}
          onSendMessage={handleSendMessage}
          onSelectProduct={handleSelectProduct}
          onAcceptOffer={handleAcceptOffer}
          onRejectOffer={handleRejectOffer}
        />
      );
    if (page === "sell")
      return (
        <SellPage
          setPage={setPage}
          location={location}
          user={user}
          categories={categoriesList}
          onCreateProduct={handleCreateProduct}
          onSelectProduct={handleSelectProduct}
          draftId={draftToResume}
          products={productsList}
          key={draftToResume ?? "new"}
        />
      );
    if (page === "my-ads")
      return (
        <MyAdsPage
          setPage={setPage}
          products={productsList}
          accountId={account?.id}
          onSelectProduct={handleSelectProduct}
          onDeleteProduct={handleDeleteProduct}
          onUpdateProduct={handleUpdateProduct}
          onStatusChange={handleProductStatusChange}
          onResumeDraft={(id) => {
            setDraftToResume(id);
            setPage("sell");
          }}
        />
      );
    if (page === "settings")
      return (
        <SettingsPage
          setPage={setPage}
          user={user}
          onSaveProfile={handleSaveProfile}
          profileLoading={profileLoading}
          profileError={profileError}
          onRetryProfile={() => setProfileRetry((value) => value + 1)}
          dark={dark}
          setDark={setDark}
          onLogout={handleLogout}
          onManageCookiePreferences={() => setShowConsent(true)}
        />
      );
    if (page === "login")
      return (
        <LoginPage
          onLogin={handleLogin}
          setPage={setPage}
        />
      );
    if (page === "register")
      return (
        <RegisterPage
          setPage={setPage}
          onRegistered={() => {
            setPage("login");
            setNotice("Account created. Please log in.");
          }}
        />
      );
    if (page === "forgot-password" || page === "reset-password")
      return <PasswordRecoveryPage key={page} reset={page === "reset-password"} token={resetToken}
        onResetComplete={() => {
          setResetToken(null);
          window.history.replaceState(null, "", window.location.href);
        }} setPage={setPage} />;
    if (page === "account")
      return (
        <AccountPage
          setPage={setPage}
          favorites={favorites}
          toggle={toggle}
          user={user}
          account={account}
          profileError={profileError}
          products={productsList}
          onSelectProduct={handleSelectProduct}
        />
      );
    return (
      <HomePage
        setPage={setPage}
        favorites={favorites}
        toggle={toggle}
        products={productsList}
        categories={categoriesList}
        onSelectProduct={handleSelectProduct}
        onSearch={handleHeaderSearch}
      />
    );
  }, [
    page,
    favorites,
    location,
    user,
    loggedIn,
    authLoading,
    authError,
    account,
    profileLoading,
    profileError,
    resetToken,
    productsList,
    categoriesList,
    conversationsList,
    selectedProductId,
    searchQuery,
    selectedCategory,
    activeConversationId,
    draftToResume,
  ]);

  // Forget the draft when the seller leaves the sell page
  useEffect(() => {
    if (page !== "sell") setDraftToResume(null);
  }, [page]);

  return (
    <div className="app">
      {page !== "sell" && (
        <Header
          page={page}
          setPage={setPage}
          dark={dark}
          setDark={setDark}
          loggedIn={loggedIn}
          location={location}
          onLocationChange={setLocation}
          user={user}
          searchQuery={searchQuery}
          onSearch={handleHeaderSearch}
          favoritesCount={favorites.size}
          onCategorySelect={handleHeaderCategorySelect}
          onLogout={handleLogout}
        />
      )}
      <Suspense
        fallback={
          <div className="shell page-loading" style={{ padding: "40px 0", minHeight: "50vh" }}>
            <div
              className="skeleton-image skeleton-shimmer"
              style={{ maxWidth: "800px", margin: "0 auto", height: "180px", borderRadius: "16px" }}
            />
          </div>
        }
      >
        {content}
      </Suspense>
      {page === "home" && <Footer />}
      {page !== "sell" && (
        <MobileNav page={page} setPage={setPage} loggedIn={loggedIn} user={user} />
      )}
      {notice && (
        <div className="action-notice" role="status">
          <span>
            <Icon name="check" />
          </span>
          {notice}
        </div>
      )}
      {showConsent && <CookieConsent onSave={saveConsent} />}
    </div>
  );
}
