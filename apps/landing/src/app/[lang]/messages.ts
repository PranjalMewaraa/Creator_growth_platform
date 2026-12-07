// Every word the landing page shows, in English and Simplified Chinese. The claims come from the
// pitch (docs/LumexMedia-pitch.docx) and from what the product does today: nothing here is a
// number or a quote that was not checked. Where a capability is still coming (posting reels,
// YouTube, rupee plans), the copy says so rather than implying it.

export const LOCALES = ['en', 'zh'] as const;
export type Locale = (typeof LOCALES)[number];
export const hasLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value);
export const LANGUAGE_TAG: Record<Locale, string> = { en: 'en', zh: 'zh-CN' };

const en = {
  meta: {
    title: 'Lumex Media: from idea to posted, in one place',
    description:
      'One workspace for creators and small brands. Write, design, film, caption, schedule and post in your own voice, in English or Chinese, with the cost shown before you create.',
  },
  nav: {
    how: 'How it works',
    features: 'What it makes',
    pricing: 'Fair pricing',
    faq: 'Questions',
    signIn: 'Sign in',
    cta: 'Get started',
    language: '中文',
    languageLabel: 'Switch to Chinese',
    menu: 'Menu',
    close: 'Close menu',
  },
  hero: {
    eyebrow: 'For creators and small brands',
    title: 'From idea to posted,',
    titleAccent: 'in one place',
    body: 'Tell Lumex your brand once. It writes, designs and films in your voice, adds captions, and schedules the post, so one idea becomes a finished reel without four other apps.',
    cta: 'Get started',
    secondary: 'See how it works',
    note: 'You see the cost before anything is made. Failed results are refunded automatically.',
    idea: 'Why your oven runs hotter than the dial says',
    ideaLabel: 'Your idea',
    caption: ['Your', 'oven', 'is', 'lying', 'to', 'you'],
    scriptCard: 'Script',
    scriptScore: 'Hook 9 · Pacing 8 · Clarity 9',
    thumbCard: 'Thumbnail',
    thumbText: 'Ovens lie',
    scheduleCard: 'Scheduled',
    scheduleWhen: 'Thu · 7:30 pm',
    reelLabel: 'Reel preview',
    scrollHint: 'Scroll',
  },
  marquee: {
    label: 'Formats it can make',
    items: [
      'Myth-buster',
      'Customer story',
      'Launch post',
      'Explainer reel',
      'Recipe in 30 seconds',
      'Before and after',
      'Founder note',
      'Product demo',
      'Tips carousel',
      'Story from your own pictures',
    ],
  },
  problem: {
    eyebrow: 'The problem',
    title: 'One post, five apps, five bills',
    body: 'One tool writes the script, another makes the picture, another the video, another the captions, another posts it. You copy files between them and explain your brand again every time.',
    tools: ['Script writer', 'Image tool', 'Video tool', 'Caption app', 'Scheduler'],
    perMonth: '₹ / month',
    afterNote: 'One workspace, one brand profile, one bill',
  },
  orbit: {
    eyebrow: 'One idea, every piece',
    title: 'One idea becomes all of this',
    label: 'What Lumex made from one idea about ovens',
    hint: 'Drag to turn it',
  },
  shots: {
    open: 'Open picture',
    close: 'Close',
    model: 'Model',
    told: 'What it was told',
    matched: 'Matched to scene 1, so the kitchen stays the same',
    brief:
      'Every picture on this page shares one brief: a small Indian home kitchen in warm window light, with no text in the picture, so our own captions sit cleanly on top.',
    items: {
      'hero-reel': {
        title: 'Reel frame',
        told: 'A countertop oven glowing orange in a dim kitchen, a tray of cookies and a thermometer inside, dark space at the top and bottom for captions.',
      },
      'story-1': {
        title: 'Scene 1: ingredients',
        told: 'Overhead on a wooden counter by the window: flour, an egg, butter, jaggery and cardamom, laid out to start baking.',
      },
      'story-2': {
        title: 'Scene 2: the dough',
        told: 'Same counter and light. Hands rolling cookie dough into rows on a dark tray.',
      },
      'story-3': {
        title: 'Scene 3: into the oven',
        told: 'The tray sliding into the glowing oven, the thermometer visible on the rack.',
      },
      'story-4': {
        title: 'Scene 4: cooling',
        told: 'Golden cookies cooling on a wire rack by the window, one broken in half.',
      },
      'thumb-myth': {
        title: 'Thumbnail: Myth #3',
        told: 'A row of golden cookies with one burnt in the middle, empty space on the left for the title.',
      },
      'thumb-new': {
        title: 'Thumbnail: New in',
        told: 'A sage-green ceramic kettle beside two cups on the counter, empty space on the left for the title.',
      },
      'thumb-tips': {
        title: 'Thumbnail: 5 tips',
        told: 'Five brass bowls of whole spices in a row: turmeric, chilli, cumin, cardamom and cinnamon.',
      },
      creator: {
        title: 'Creator at work',
        told: 'A creator filming herself with a phone on a tripod, holding a tray of cookies, the oven glowing behind her.',
      },
    },
  },
  how: {
    eyebrow: 'How it works',
    title: 'Four steps, one sitting',
    steps: [
      {
        title: 'Tell it about your brand once',
        body: 'Tone, topics, goals, colours and the words you never use. Every script, image and video follows them from then on.',
      },
      {
        title: 'Get a script worth saying',
        body: 'A writers’ room drafts angles and hooks, picks the strongest, checks the length and your banned words, and scores the result before you see it.',
      },
      {
        title: 'Turn it into a reel',
        body: 'Images with clean text on top, video with voiceover, captions and your logo, or a story built from your own pictures.',
      },
      {
        title: 'Schedule and post',
        body: 'Plan the week on a calendar, see empty days at a glance, and publish to Instagram and LinkedIn with automatic retries.',
      },
    ],
  },
  features: {
    eyebrow: 'What it makes',
    title: 'Everything a post needs, made to match',
    items: {
      script: {
        title: 'Scripts with a score card',
        body: 'Hook, beats and call to action, timed to your length, with what to show on screen. Each one is rated for hook, pacing, clarity and brand fit.',
      },
      captions: {
        title: 'Captions for any video',
        body: 'Upload a video, get timed captions in English or Chinese, edit them, and burn them in with a style that fits your brand.',
      },
      storyboard: {
        title: 'Storyboard from your pictures',
        body: 'Each picture you upload becomes a scene, exactly as you drew it, and the scenes are joined into one smooth video.',
      },
      images: {
        title: 'Images and thumbnails',
        body: 'Eye-catching visuals with text added cleanly by us, never scribbled by the AI.',
      },
      calendar: {
        title: 'Calendar and scheduling',
        body: 'See the week, fill the gaps, post at the right time.',
      },
      insights: {
        title: 'Post insights',
        body: 'See which posts beat your usual, so you know what to make next.',
      },
      glassBox: {
        title: 'No black box',
        body: 'Open any result and see exactly what the AI was told and why.',
      },
    },
    scoreLabels: ['Hook', 'Pacing', 'Clarity', 'Brand fit'],
    scriptLines: [
      { part: 'Hook', time: '0–2s', text: 'Your oven is lying to you.' },
      { part: 'Beat 1', time: '2–9s', text: 'Most ovens run hotter than the dial says.' },
      { part: 'Beat 2', time: '9–18s', text: 'A cheap thermometer shows by how much.' },
      { part: 'Call to action', time: '28–32s', text: 'Follow for part two.' },
    ],
    captionSample: 'Most ovens run hotter',
    calendarDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    insightLabel: 'Saves vs your usual',
    imageLabels: ['Myth #3', 'New in', '5 tips'],
    glass: [
      ['tone', 'warm, plain'],
      ['avoid', '"cheap"'],
      ['instructions', 'version 14'],
    ],
  },
  pricing: {
    eyebrow: 'Fair pricing',
    title: 'You pay for what you receive',
    body: 'Every generation shows its cost before you click, in rupees. If a result fails, the credits come back on their own. No paying for attempts that did not work.',
    estimate: 'Before you create',
    estimateLine: 'Script, final draft on Gemini 3.5 Flash',
    estimateValue: '18 credits · ₹9',
    example: 'Example at today’s rates',
    refund: 'If it fails',
    refundLine: 'Credits returned',
    refundValue: 'Automatically',
    plans:
      'Simple plans and UPI payment are on the way. Start now and see the cost of each thing you make.',
  },
  local: {
    eyebrow: 'Built for India and for Chinese speakers',
    title: 'Made with you in mind, not as an afterthought',
    points: [
      {
        title: 'Prices in rupees',
        body: 'Know what each thing costs in the currency you earn in.',
      },
      { title: 'A voice that sounds local', body: 'An Indian English voiceover for your reels.' },
      {
        title: 'Fully in Chinese',
        body: 'The app, the scripts, Mandarin voiceover and Chinese captions.',
      },
    ],
    captionEn: 'Most ovens run hotter',
    captionZh: '大多数烤箱都偏热',
  },
  audience: {
    eyebrow: 'Who it is for',
    title: 'If you make content, it is built for you',
    items: [
      { who: 'Solo creators', what: 'Post more often without paying for and juggling many apps.' },
      { who: 'Small brands and D2C', what: 'Keep every post on brand, whoever makes it.' },
      {
        who: 'Storytellers and explainers',
        what: 'Turn a set of pictures into a finished story video.',
      },
      {
        who: 'Chinese-speaking creators',
        what: 'Use the whole product and create the content in Chinese.',
      },
    ],
  },
  faq: {
    eyebrow: 'Questions',
    title: 'Before you start',
    items: [
      {
        q: 'Can it post videos to Instagram and LinkedIn?',
        a: 'Today it posts images directly. Posting reels and videos is the next thing we are building, followed by YouTube Shorts and TikTok.',
      },
      {
        q: 'How does pricing work?',
        a: 'You use credits, and each generation shows its cost in rupees before you create it. If something fails, the credits are returned automatically.',
      },
      {
        q: 'Will it sound like my brand?',
        a: 'You fill in a brand profile once: tone, topics, goals, words to avoid and colours. Every script, image and video follows it.',
      },
      {
        q: 'Can I see why the AI made something?',
        a: 'Yes. Any result can be opened to show exactly what the AI was told, and which version of the instructions was used.',
      },
      {
        q: 'Does it work in Chinese?',
        a: 'Fully. The app, the scripts, Mandarin voiceover and Chinese captions.',
      },
    ],
  },
  final: {
    title: 'Your next post, start to finish',
    body: 'Bring one idea. Leave with a script, a reel and a time to post it.',
    cta: 'Get started',
    secondary: 'Sign in',
  },
  footer: {
    line: 'From idea to posted, in one place.',
    rights: '© 2026 Lumex Media',
  },
};

export type Copy = typeof en;
export type ShotKey = keyof Copy['shots']['items'];

const zh: Copy = {
  meta: {
    title: 'Lumex Media：从创意到发布，一站完成',
    description:
      '为创作者和小品牌打造的一体化工作区。用你自己的风格写脚本、做图、做视频、加字幕、排期和发布，支持中英文，创作前就能看到费用。',
  },
  nav: {
    how: '使用流程',
    features: '能做什么',
    pricing: '公平计费',
    faq: '常见问题',
    signIn: '登录',
    cta: '开始使用',
    language: 'EN',
    languageLabel: '切换到英文',
    menu: '菜单',
    close: '关闭菜单',
  },
  hero: {
    eyebrow: '为创作者和小品牌打造',
    title: '从创意到发布，',
    titleAccent: '一站完成',
    body: '只需告诉 Lumex 一次你的品牌。它会用你的风格写脚本、做图、做视频、加字幕，再帮你排期发布。一个想法，变成一条完整的短视频，不用再开四个应用。',
    cta: '开始使用',
    secondary: '看看怎么用',
    note: '创作之前就能看到费用。生成失败会自动退还积分。',
    idea: '为什么你的烤箱比刻度更热',
    ideaLabel: '你的想法',
    caption: ['你的', '烤箱', '在', '骗', '你'],
    scriptCard: '脚本',
    scriptScore: '开头 9 · 节奏 8 · 清晰 9',
    thumbCard: '封面',
    thumbText: '烤箱会骗人',
    scheduleCard: '已排期',
    scheduleWhen: '周四 · 晚上 7:30',
    reelLabel: '短视频预览',
    scrollHint: '向下滚动',
  },
  marquee: {
    label: '可以制作的内容形式',
    items: [
      '辟谣科普',
      '客户故事',
      '新品发布',
      '讲解短视频',
      '30 秒食谱',
      '前后对比',
      '创始人寄语',
      '产品演示',
      '干货图文',
      '用你自己的图片讲故事',
    ],
  },
  problem: {
    eyebrow: '问题在哪里',
    title: '一条内容，五个应用，五份账单',
    body: '一个工具写脚本，一个做图，一个做视频，一个加字幕，一个负责发布。你在它们之间来回搬文件，每次都要重新解释一遍你的品牌。',
    tools: ['脚本工具', '做图工具', '视频工具', '字幕应用', '排期工具'],
    perMonth: '₹ / 月',
    afterNote: '一个工作区，一份品牌档案，一份账单',
  },
  orbit: {
    eyebrow: '一个想法，所有内容',
    title: '一个想法，变成这一切',
    label: 'Lumex 围绕一个关于烤箱的想法做出的内容',
    hint: '拖动旋转',
  },
  shots: {
    open: '查看图片',
    close: '关闭',
    model: '模型',
    told: 'AI 收到的指令',
    matched: '以第 1 个场景为参照，保持同一个厨房',
    brief:
      '本页所有图片共用一份设定：一间温暖窗光下的印度家庭小厨房，画面里不含文字，这样我们自己的字幕可以干净地叠加上去。',
    items: {
      'hero-reel': {
        title: '短视频画面',
        told: '昏暗厨房里一台发着橙光的台式烤箱，里面有一盘饼干和一支温度计，画面上下留出暗部放字幕。',
      },
      'story-1': {
        title: '场景 1：准备食材',
        told: '俯拍窗边的木台面：面粉、一个鸡蛋、黄油、粗糖和豆蔻，准备开始烘焙。',
      },
      'story-2': {
        title: '场景 2：揉面团',
        told: '同样的台面和光线。双手把饼干面团搓成小球，整齐摆在深色烤盘上。',
      },
      'story-3': {
        title: '场景 3：送进烤箱',
        told: '烤盘滑进发光的烤箱，架子上能看到温度计。',
      },
      'story-4': {
        title: '场景 4：放凉',
        told: '金黄的饼干在窗边的晾架上放凉，其中一块掰成了两半。',
      },
      'thumb-myth': {
        title: '封面：误区 #3',
        told: '一排金黄的饼干，中间有一块烤焦了，左侧留白放标题。',
      },
      'thumb-new': {
        title: '封面：新品',
        told: '台面上一把灰绿色陶瓷水壶和两只小杯子，左侧留白放标题。',
      },
      'thumb-tips': {
        title: '封面：5 个技巧',
        told: '五只黄铜小碗排成一排，装着整粒香料：姜黄、辣椒、孜然、豆蔻和肉桂。',
      },
      creator: {
        title: '创作者在拍摄',
        told: '一位创作者用三脚架上的手机拍自己，手里端着一盘饼干，身后的烤箱发着光。',
      },
    },
  },
  how: {
    eyebrow: '使用流程',
    title: '四步，一次完成',
    steps: [
      {
        title: '告诉它一次你的品牌',
        body: '语气、话题、目标、品牌色和你从不使用的词。之后的每个脚本、图片和视频都会遵循这些设定。',
      },
      {
        title: '得到值得说出口的脚本',
        body: '“编剧室”先构思角度和开头，挑出最强的一版，检查时长和禁用词，并在你看到之前打好分。',
      },
      {
        title: '变成一条短视频',
        body: '文字干净叠加的图片，带配音、字幕和你的 Logo 的视频，或者用你自己的图片拼成的故事。',
      },
      {
        title: '排期并发布',
        body: '在日历上规划一周，空档一目了然，发布到 Instagram 和 LinkedIn，失败会自动重试。',
      },
    ],
  },
  features: {
    eyebrow: '能做什么',
    title: '一条内容需要的一切，风格统一',
    items: {
      script: {
        title: '带评分卡的脚本',
        body: '开头、要点和行动号召，按你的时长分配好，并写明画面上要展示什么。每份脚本都会按开头、节奏、清晰度和品牌契合度打分。',
      },
      captions: {
        title: '任何视频都能加字幕',
        body: '上传视频，得到带时间轴的中文或英文字幕，可以编辑，再用符合品牌的样式烧录进画面。',
      },
      storyboard: {
        title: '用你的图片做分镜',
        body: '你上传的每张图片都会按原样变成一个场景，再把所有场景连成一条流畅的视频。',
      },
      images: {
        title: '图片和封面',
        body: '吸睛的画面，文字由我们干净地叠加上去，而不是让 AI 乱画。',
      },
      calendar: {
        title: '日历与排期',
        body: '看清一周，补上空档，在合适的时间发布。',
      },
      insights: {
        title: '内容洞察',
        body: '看看哪些内容比平时表现更好，就知道下一条该做什么。',
      },
      glassBox: {
        title: '没有黑箱',
        body: '打开任何一个结果，都能看到 AI 收到了什么指令，以及为什么这样做。',
      },
    },
    scoreLabels: ['开头', '节奏', '清晰度', '品牌契合'],
    scriptLines: [
      { part: '开头', time: '0–2秒', text: '你的烤箱在骗你。' },
      { part: '要点 1', time: '2–9秒', text: '大多数烤箱都比刻度显示的更热。' },
      { part: '要点 2', time: '9–18秒', text: '一支便宜的温度计就能看出差多少。' },
      { part: '行动号召', time: '28–32秒', text: '关注我，看第二集。' },
    ],
    captionSample: '大多数烤箱都偏热',
    calendarDays: ['一', '二', '三', '四', '五', '六', '日'],
    insightLabel: '收藏数，对比平时',
    imageLabels: ['误区 #3', '新品', '5 个技巧'],
    glass: [
      ['语气', '温暖、直白'],
      ['禁用词', '“便宜”'],
      ['指令', '第 14 版'],
    ],
  },
  pricing: {
    eyebrow: '公平计费',
    title: '只为你真正拿到的结果付费',
    body: '每次生成之前都会用卢比显示费用。如果结果失败，积分会自动退回。不用再为没成功的尝试买单。',
    estimate: '创作之前',
    estimateLine: '脚本，终稿使用 Gemini 3.5 Flash',
    estimateValue: '18 积分 · ₹9',
    example: '按当前价格的示例',
    refund: '如果失败',
    refundLine: '积分退回',
    refundValue: '自动完成',
    plans: '简单的套餐和 UPI 支付即将上线。现在就开始，每样东西的费用都清清楚楚。',
  },
  local: {
    eyebrow: '为印度和中文用户打造',
    title: '从一开始就为你设计，而不是事后补上',
    points: [
      { title: '以卢比计价', body: '每样东西多少钱，用你赚钱的货币一目了然。' },
      { title: '听起来很本地的声音', body: '为你的短视频提供印度英语配音。' },
      { title: '完整的中文支持', body: '应用界面、脚本、普通话配音和中文字幕。' },
    ],
    captionEn: 'Most ovens run hotter',
    captionZh: '大多数烤箱都偏热',
  },
  audience: {
    eyebrow: '适合谁',
    title: '只要你在做内容，它就是为你做的',
    items: [
      { who: '个人创作者', what: '更频繁地发布，不用再为多个应用付费和来回切换。' },
      { who: '小品牌和 D2C 商家', what: '无论谁来做，每条内容都保持品牌一致。' },
      { who: '讲故事和做科普的人', what: '把一组图片变成一条完整的故事视频。' },
      { who: '中文创作者', what: '整个产品和创作的内容都可以使用中文。' },
    ],
  },
  faq: {
    eyebrow: '常见问题',
    title: '开始之前',
    items: [
      {
        q: '能直接把视频发到 Instagram 和 LinkedIn 吗？',
        a: '目前可以直接发布图片。发布短视频和视频是我们正在做的下一件事，之后会支持 YouTube Shorts 和 TikTok。',
      },
      {
        q: '怎么计费？',
        a: '使用积分，每次生成之前都会用卢比显示费用。如果生成失败，积分会自动退回。',
      },
      {
        q: '内容会符合我的品牌吗？',
        a: '你只需要填写一次品牌档案：语气、话题、目标、禁用词和品牌色。之后每个脚本、图片和视频都会遵循它。',
      },
      {
        q: '能看到 AI 为什么这样做吗？',
        a: '可以。任何结果都能打开，查看 AI 收到的完整指令，以及使用的是哪个版本的设定。',
      },
      {
        q: '支持中文吗？',
        a: '完全支持。应用界面、脚本、普通话配音和中文字幕。',
      },
    ],
  },
  final: {
    title: '你的下一条内容，从头到尾',
    body: '带一个想法来，带着脚本、短视频和发布时间离开。',
    cta: '开始使用',
    secondary: '登录',
  },
  footer: {
    line: '从创意到发布，一站完成。',
    rights: '© 2026 Lumex Media',
  },
};

export const COPY: Record<Locale, Copy> = { en, zh };
