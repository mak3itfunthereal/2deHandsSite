export type Page =
  | "home"
  | "search"
  | "detail"
  | "chat"
  | "sell"
  | "account"
  | "my-ads"
  | "settings"
  | "login"
  | "register"
  | "forgot-password"
  | "reset-password";

export type Account = {
  id: number;
  username: string;
  email: string;
  isVerified: boolean;
  createdAt: string;
  role: string;
};

export type AuthSession = {
  token: string;
  expiresAt: string;
};

export type UserProfile = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  city?: string;
  bio?: string;
  avatar?: string;
};

export type SellerProfile = {
  name: string;
  isVerified: boolean;
  joinedAt: string;
  city: string;
  bio: string;
  rating: number | null;
  reviewCount: number;
};

export type ConsentPreferences = {
  personalization: boolean;
  location: boolean;
};

export type LocationPreference = {
  city: string;
  postcode: string;
  radius: number;
  lat: number;
  lon: number;
};

export type Category = {
  id: number;
  parentId: number | null;
  name: string;
  slug: string;
  image?: string;
};

export type Product = {
  id: number;
  title: string;
  price: string;
  priceAmount?: number;
  city: string;
  distance: string;
  state: string;
  category: string;
  image: string;
  thumbnail?: string;
  images?: string[];
  thumbnails?: string[];
  description?: string;
  top?: boolean;
  isBoosted?: boolean;
  /** End date (ISO) of a bought Top boost */
  topUntil?: string;
  lat: number;
  lon: number;
  sellerName?: string;
  sellerId?: number;
  sellerInitials?: string;
  sellerVerified?: boolean;
  createdAt?: string;
  isUserAd?: boolean;
  calculatedDistance?: number;
  adStatus?: "active" | "reserved" | "sold";
  auctionEndAt?: string | null;
  allowsShipping?: boolean;
  allowsPickup?: boolean;
  allowsOffers?: boolean;
  /** How many times the ad was viewed (comes from the backend) */
  views?: number;
  /** How many users saved this ad as favorite (comes from the backend) */
  favoritesCount?: number;
  allowsProtection?: boolean;
  bids?: Array<{
    id: string;
    bidderName: string;
    amount: number;
    time: string;
    status?: "active" | "pending" | "accepted" | "rejected" | "declined" | "retracted";
    outbidNotificationSent?: boolean;
    autoBidTriggered?: boolean;
    leadingBidAmount?: number;
    maxAmount?: number;
  }>;
};

export type ChatMessage = {
  id: string;
  sender: "me" | "them";
  text: string;
  time: string;
  offerAmount?: number;
};

export type Conversation = {
  id: string;
  productId?: number;
  productTitle?: string;
  productImage?: string;
  productPrice?: string;
  initials: string;
  name: string;
  msg: string;
  time: string;
  unread?: number;
  isSeller?: boolean;
  acceptedPrice?: number | null;
  offerStatus?: "none" | "pending" | "accepted" | "rejected";
  messages: ChatMessage[];
};
