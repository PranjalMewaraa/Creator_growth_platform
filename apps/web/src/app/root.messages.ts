import { defineMessages } from '@/i18n/define';

/** The root layout's tab title, and the app-level error and not-found pages. */
export const rootMessages = defineMessages(
  {
    product: 'Lumex Media',
    errorTitle: 'Something went wrong',
    retry: 'Try again',
    errorBody:
      'The page could not be shown. Nothing you made has been lost: every job and post is kept on the server, not on this screen.',
    reference: 'Reference {digest}',
    notFoundMeta: 'Not found',
    notFoundTitle: 'There is nothing at this address',
    notFoundBody:
      'The link may be old, or it may point to a workspace you are not a member of. Nothing has been lost; it is simply not here.',
  },
  {
    product: 'Lumex Media',
    errorTitle: '出了点问题',
    retry: '重试',
    errorBody: '页面无法显示。你创作的内容都没有丢失：所有任务和帖子都保存在服务器上，而不是这个页面里。',
    reference: '参考编号 {digest}',
    notFoundMeta: '未找到',
    notFoundTitle: '这个地址什么都没有',
    notFoundBody: '链接可能已过期，或者指向了一个你不是成员的工作区。没有任何内容丢失，只是它不在这里。',
  },
);
