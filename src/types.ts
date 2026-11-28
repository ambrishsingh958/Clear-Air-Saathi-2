export type NavTab =
  | 'home'
  | 'explore'
  | 'news'
  | 'my-feed'
  | 'stories'
  | 'communities'
  | 'ai-assistant'
  | 'challenges'
  | 'report-pollution'
  | 'clearair-tools'
  | 'notifications'
  | 'messages'
  | 'profile'
  | 'settings';

export interface BadgeInfo {
  id: string;
  name: string;
  thresholdPoints: number;
  description: string;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  city: string;
  avatarColor: string;
  avatarInitials: string;
  role: string;
  points: number;
  badges: BadgeInfo[];
  followersCount: number;
  followingCount: number;
  postsCount: number;
  communitiesCount: number;
  isFollowing: boolean;
  createdAt: string;
}

export interface PostAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
  city?: string;
  isFollowing?: boolean;
}

export interface PostItem {
  id: string;
  userId: string;
  author: PostAuthor;
  communityId: string | null;
  communityName: string | null;
  category: string;
  content: string;
  imageUrl: string | null;
  city: string;
  locality: string;
  showLocation: boolean;
  aqiSnapshot: number | null;
  hashtags: string[];
  isAiAssisted: boolean;
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  bookmarkedByMe: boolean;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  userId: string;
  parentCommentId: string | null;
  content: string;
  createdAt: string;
  author: PostAuthor;
}

export interface StoryReaction {
  id: string;
  reaction: string;
  reply_text: string;
  created_at: string;
  display_name: string;
  username: string;
}

export interface StoryItem {
  id: string;
  userId: string;
  author: PostAuthor;
  storyType: string;
  textContent: string;
  mediaUrl: string | null;
  bgTheme: string;
  city: string;
  privacy: 'public' | 'followers';
  expiresAt: string;
  createdAt: string;
  reactions: StoryReaction[];
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  location: string;
  category: string;
  section: string;
  url: string;
  imageUrl: string;
  isLive: boolean;
}

export interface NewsExplanation {
  mode: 'simple' | 'detailed' | 'action';
  headlineSummary: string;
  reportedFacts: string[];
  aiInterpretation: {
    familyImpact: string;
    environmentalImpact: string;
    cityRelevance: string;
  };
  practicalActions: string[];
  uncertainties: string[];
  disclaimer: string;
}

export interface CommunityItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  city: string;
  category: string;
  bannerImage: string | null;
  announcement: string;
  nextEventTitle: string;
  nextEventDate: string;
  membersCount: number;
  postsCount: number;
  joined: boolean;
  members: Array<{
    id: string;
    username: string;
    display_name: string;
    avatar_color: string;
    avatar_initials: string;
    city: string;
    role: string;
  }>;
}

export interface PollutionReportItem {
  id: string;
  category: string;
  description: string;
  imageUrl: string | null;
  city: string;
  generalArea: string;
  status: 'Submitted' | 'Under Review' | 'Resolved';
  upvotesCount: number;
  upvotedByMe: boolean;
  createdAt: string;
  reporterLabel: string;
}

export interface ChallengeItem {
  id: string;
  title: string;
  description: string;
  category: string;
  durationDays: number;
  pointsPerLog: number;
  targetLogs: number;
  badgeName: string;
  participantsCount: number;
  joined: boolean;
  myProgress: {
    logsCount: number;
    pointsEarned: number;
    lastLogNote: string;
    lastLogImage: string | null;
    updatedAt: string;
  } | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  city: string;
  avatarColor: string;
  avatarInitials: string;
  points: number;
  badgesCount?: number;
}

export interface CityAqiReading {
  city: string;
  state: string;
  aqi: number;
  category: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  healthAdvice: string;
  maskRecommendation: string;
  outdoorGuidance: string;
  updatedAt: string;
  isLive: boolean;
  sourceLabel: string;
}

export interface MessageThread {
  peer: {
    id: string;
    username: string;
    displayName: string;
    city: string;
    avatarColor: string;
    avatarInitials: string;
  };
  lastMessage: string;
  lastAt: string;
  unreadCount: number;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkTab: NavTab;
  isRead: boolean;
  createdAt: string;
}
