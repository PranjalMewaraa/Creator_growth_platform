import { defineMessages } from '@/i18n/define';

export const workLedgerMessages = defineMessages(
  {
    region: 'What is happening',
    working: 'Working',
    count: '{index} of {total}',
    seconds: '{n}s',
    // The writers' room steps (Phase 4), by stage key. Other stages show the worker's label.
    stage_angles: 'Finding angles',
    stage_hooks: 'Writing and scoring hooks',
    stage_drafts: 'Writing two drafts',
    stage_rewrite: 'Editing the best draft',
    stage_checks: 'Checking length and banned words',
    stage_score: 'Scoring the script',
  },
  {
    region: '当前进度',
    working: '处理中',
    count: '{index} / {total}',
    seconds: '{n} 秒',
    stage_angles: '寻找切入角度',
    stage_hooks: '撰写并评估开头钩子',
    stage_drafts: '撰写两版草稿',
    stage_rewrite: '精修最佳草稿',
    stage_checks: '检查时长和禁用词',
    stage_score: '为脚本打分',
  },
);
