import { useEffect, useState } from 'react';
import { BarChart3, Eye, Heart, MessageCircle, Sparkles } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { PostItem, StoryItem } from '../types';

export function CreatorStudioPage() {
  const { user } = useApp();
  const [myPosts, setMyPosts] = useState<PostItem[]>([]);
  const [myStories, setMyStories] = useState<StoryItem[]>([]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      apiFetch<{ posts: PostItem[] }>('/api/posts').catch(() => ({ posts: [] })),
      apiFetch<{ stories: StoryItem[] }>('/api/stories').catch(() => ({ stories: [] })),
    ]).then(([pRes, sRes]) => {
      setMyPosts((pRes.posts || []).filter((p) => p.authorId === user.uid));
      setMyStories((sRes.stories || []).filter((s) => s.authorId === user.uid));
    });
  }, [user]);

  const totalLikes = myPosts.reduce((sum, p) => sum + (p.likesCount || 0), 0);
  const totalComments = myPosts.reduce((sum, p) => sum + (p.commentsCount || 0), 0);
  const totalStoryViews = myStories.reduce((sum, s) => sum + (s.viewers?.length || 0), 0);

  const chartData = [
    { name: 'Creativity', score: user?.vibeCreativity || 0 },
    { name: 'Social', score: user?.vibeSocial || 0 },
    { name: 'Chats', score: user?.vibeConversations || 0 },
    { name: 'Face-Offs', score: user?.vibeFaceOffs || 0 },
    { name: 'Live', score: user?.vibeLive || 0 },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider">
          <BarChart3 className="w-4 h-4" /> Insights
        </div>
        <h1 className="font-display text-2xl font-extrabold">Creator Studio</h1>
        <p className="text-xs text-[var(--tc-muted)]">Real activity metrics from your posts, stories, and Vibe Score.</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="tc-card p-4">
          <div className="flex items-center justify-between text-[var(--tc-muted)] text-xs mb-1">
            <span>Vibe Score</span>
            <Sparkles className="w-4 h-4 text-[var(--tc-accent)]" />
          </div>
          <div className="font-display text-2xl font-extrabold text-[var(--tc-accent)]">{user?.vibeScore || 0}</div>
        </div>
        <div className="tc-card p-4">
          <div className="flex items-center justify-between text-[var(--tc-muted)] text-xs mb-1">
            <span>Likes</span>
            <Heart className="w-4 h-4 text-[var(--tc-accent)]" />
          </div>
          <div className="font-display text-2xl font-extrabold">{totalLikes}</div>
        </div>
        <div className="tc-card p-4">
          <div className="flex items-center justify-between text-[var(--tc-muted)] text-xs mb-1">
            <span>Comments</span>
            <MessageCircle className="w-4 h-4 text-[var(--tc-accent)]" />
          </div>
          <div className="font-display text-2xl font-extrabold">{totalComments}</div>
        </div>
        <div className="tc-card p-4">
          <div className="flex items-center justify-between text-[var(--tc-muted)] text-xs mb-1">
            <span>Story Views</span>
            <Eye className="w-4 h-4 text-[var(--tc-accent)]" />
          </div>
          <div className="font-display text-2xl font-extrabold">{totalStoryViews}</div>
        </div>
      </div>

      <div className="tc-card p-5">
        <h3 className="font-display font-bold text-sm mb-4">Vibe Breakdown</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <XAxis dataKey="name" stroke="#8a9183" fontSize={11} />
              <YAxis stroke="#8a9183" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#11150f',
                  border: '1px solid #242b21',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="score" fill="#a3e635" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
