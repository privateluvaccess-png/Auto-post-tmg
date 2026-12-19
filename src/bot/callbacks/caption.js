'use strict';
const channelsSvc = require('../../modules/channels/channels.service');
const linksSvc = require('../../modules/links/links.service');
const { buildExtra } = require('../../modules/links/payload');
const { sendMedia } = require('../../modules/publishing/media');
const imagesRepo = require('../../repositories/images.repository');
const stateRouter = require('../../modules/admin/stateRouter');
const { channelPicker, notFound } = require('../../modules/admin/pickers');
const { channelLabel } = require('../../modules/admin/format');
const { show, reply } = require('../../utilities/ui');
const { btn, build, backBtn } = require('../../utilities/keyboard');
const { escapeHtml: h } = require('../../utilities/html');

async function screen(ctx, no, notice = '') {
  const ch = await channelsSvc.getByNumber(no);
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('cl:menu')]]));
  const { settings: s } = await channelsSvc.getDetails(ch);
  const text = `${notice}<b>🔗 Caption & link — ${channelLabel(ch)}</b>\nCaption: ${s.caption ? h(s.caption) : '—'}\nLink: ${s.link_url ? h(s.link_url) : '—'}\nButton text: <b>${h(s.button_text)}</b>\n\n<i>Changes apply to future posts.</i>`;
  return show(ctx, text, build([
    [btn('✏️ Set caption', `cl:cap:${no}`), btn('🧽 Clear caption', `cl:clrcap:${no}`)],
    [btn('🔗 Set link', `cl:link:${no}`), btn('🧽 Clear link', `cl:clrlink:${no}`)],
    [btn('🔘 Button text', `cl:btn:${no}`), btn('👁 Preview', `cl:preview:${no}`)],
    [backBtn(`ch:open:${no}`)],
  ]));
}

function textState(action, fn, okText) {
  stateRouter.register(action, async (ctx, p) => {
    const ch = await channelsSvc.getByNumber(p.no);
    if (!ch) { await stateRouter.clearState(ctx); return reply(ctx, notFound('Channel')); }
    const r = await fn(ch.id, ctx.message.text || '');
    if (!r.ok) return reply(ctx, `⚠️ ${r.error}`);
    await stateRouter.clearState(ctx);
    return reply(ctx, okText, build([[btn('Back', `cl:ch:${p.no}`)]]));
  });
}
textState('await_caption', linksSvc.setCaption, '✅ Caption saved.');
textState('await_link', linksSvc.setLink, '✅ Link saved. A button will appear under each image.');
textState('await_button', linksSvc.setButtonText, '✅ Button text saved.');

const prompts = {
  cap: ['await_caption', 'Send the caption text (max 1024 characters). Plain text.'],
  link: ['await_link', 'Send your promotional link, starting with <code>https://</code>.'],
  btn: ['await_button', 'Send the button text, e.g. <code>Visit Now</code> (max 32 characters).'],
};

module.exports = async function caption(ctx, action, args) {
  const no = Number(args[0]);
  if (action === 'menu') { const p = await channelPicker({ title: '🔗 Set Caption and Link', make: (n) => `cl:ch:${n}` }); return show(ctx, p.text, p.keyboard); }
  if (action === 'ch') return screen(ctx, no);
  if (prompts[action]) {
    await stateRouter.setState(ctx, prompts[action][0], { no });
    return show(ctx, prompts[action][1], build([[backBtn(`cl:ch:${no}`, '❌ Cancel')]]));
  }
  const ch = await channelsSvc.getByNumber(no);
  if (!ch) return show(ctx, notFound('Channel'), build([[backBtn('cl:menu')]]));
  if (action === 'clrcap') { await linksSvc.clearCaption(ch.id); return screen(ctx, no, '✅ Caption cleared.\n\n'); }
  if (action === 'clrlink') { await linksSvc.clearLink(ch.id); return screen(ctx, no, '✅ Link cleared.\n\n'); }
  if (action === 'preview') {
    const sample = (await imagesRepo.list(0, 1))[0];
    if (!sample) return screen(ctx, no, '⚠️ Upload an image first to preview.\n\n');
    const img = await imagesRepo.getByNumber(sample.number);
    const { settings } = await channelsSvc.getDetails(ch);
    try { await sendMedia(ctx.api, ctx.chat.id, img.media_type, img.file_id, buildExtra(settings)); } catch (e) { return screen(ctx, no, '⚠️ Preview failed.\n\n'); }
    return undefined;
  }
  return undefined;
};
