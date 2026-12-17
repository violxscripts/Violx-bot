const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  ChannelType
} = require('discord.js');
const { createCanvas, loadImage } = require('canvas');
require('dotenv').config();

// ==================== الإعدادات الرئيسية ====================
const CONFIG = {
  token: process.env.DISCORD_TOKEN || 'ضع_توكن_البوت_هنا',
  prefix: '!',
  ownerId: 'ضع_ايدي_حسابك_هنا',

  // رومات وقنوات النظام
  welcomeChannelId: 'ضع_ايدي_روم_الترحيب_هنا',
  aiChannelId: 'ضع_ايدي_روم_الذكاء_الاصطناعي_هنا',
  ticketCategoryId: 'ضع_ايدي_كاتيجوري_التذاكر_هنا',
  logChannelId: 'ضع_ايدي_روم_اللوق_هنا',

  // رتبة الدخول التلقائي
  autoRoleId: 'ضع_ايدي_رتبة_الدخول_التلقائي_هنا',

  // رابط أو مسار صورة الترحيب الخلفية (يفضل صورة عالية الجودة بمقاس 1000x450)
  welcomeBgUrl: 'https://i.imgur.com/8Km9tLL.png',

  // إعدادات مكان صورة العضو (الافتار) في صورة الترحيب
  avatarBox: {
    x: 500,      // مركز الدائرة أفقيًا (من اليسار)
    y: 195,      // مركز الدائرة عموديًا (من الأعلى)
    radius: 105  // نصف قطر الدائرة
  },

  // تخصيص مظهر الترحيب
  welcomeStyle: {
    width: 1000,
    height: 450,
    avatarShape: 'circle',      // 'circle' لدائرة أو 'rounded' لمربع بحواف دائرية
    cornerRadius: 36,         // يُستخدم فقط إذا كان avatarShape = 'rounded'
    borderColor: '#d4af37',     // لون الإطار (ذهبي فخم)
    borderWidth: 7,           // سمك الإطار
    overlayOpacity: 0.38,     // درجة تظليل الخلفية (من 0 إلى 1)
    accentColor: '#eab308',     // لون اسم العضو والزخرفة
    titleText: 'مرحباً بك في السيرفر',
    subtitlePrefix: 'العضو رقم'
  },

  // مفتاح الذكاء الاصطناعي (Gemini API)
  aiApiKey: process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '',

  // الحماية من السبام
  antiSpam: {
    enabled: true,
    maxMessages: 5,
    timeWindowMs: 5000
  }
};

// ==================== تهيئة البوت ====================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages
  ],
  partials: [Partials.Channel]
});

const spamTracker = new Map();
const aiConversationHistory = new Map();

// ==================== نظام السجلات التلقائي (Audit Log) ====================
async function sendLog(guild, title, description, color = '#d4af37') {
  if (!CONFIG.logChannelId || !guild) return;
  const logChannel = guild.channels.cache.get(CONFIG.logChannelId);
  if (!logChannel) return;

  const logEmbed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: 'نظام السجلات التلقائي' })
    .setTimestamp();

  await logChannel.send({ embeds: [logEmbed] }).catch(() => {});
}

// ==================== دوال حالة البوت ====================
function formatUptime(ms) {
  const totalSeconds = Math.floor((ms || 0) / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}ي ${hours}س ${minutes}د ${seconds}ث`;
}

function buildStatusEmbed(botClient) {
  const memoryMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  const aiStatus = CONFIG.aiApiKey ? '🟢 متصل ومفعّل' : '🔴 غير مضبوط';

  return new EmbedBuilder()
    .setColor('#d4af37')
    .setAuthor({
      name: `${botClient.user.username} • لوحة الحالة`,
      iconURL: botClient.user.displayAvatarURL()
    })
    .setTitle('📊 إحصائيات وتشغيل النظام')
    .addFields(
      { name: '📡 سرعة الاستجابة', value: `\`${botClient.ws.ping}ms\``, inline: true },
      { name: '⏱️ مدة التشغيل', value: `\`${formatUptime(botClient.uptime)}\``, inline: true },
      { name: '💾 الذاكرة المستخدمة', value: `\`${memoryMB} MB\``, inline: true },
      {
        name: '👥 عدد الأعضاء',
        value: `\`${botClient.guilds.cache.reduce((acc, g) => acc + g.memberCount, 0)}\``,
        inline: true
      },
      { name: '🤖 الذكاء الاصطناعي', value: aiStatus, inline: true },
      {
        name: '🛡️ الحماية من السبام',
        value: CONFIG.antiSpam.enabled ? '🟢 نشطة' : '⚪ متوقفة',
        inline: true
      }
    )
    .setFooter({ text: 'اضغط على زر التحديث للحصول على قراءة فورية' })
    .setTimestamp();
}

// ==================== دوال الذكاء الاصطناعي (Gemini) ====================
async function askRealAI(channelId, username, userPrompt) {
  const apiKey = CONFIG.aiApiKey;
  if (!apiKey) {
    return '⚠️ لم يتم ضبط مفتاح `GEMINI_API_KEY` بعد. أضفه في إعدادات البيئة أو داخل `CONFIG.aiApiKey` لتفعيل الرد الذكي الحقيقي.';
  }

  const history = aiConversationHistory.get(channelId) || [];
  history.push({
    role: 'user',
    parts: [{ text: `${username}: ${userPrompt}` }]
  });

  const trimmedHistory = history.slice(-10);

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'أنت مساعد ذكي داخل سيرفر ديسكورد عربي. أجب بأسلوب واضح، مفيد، ومختصر باللغة العربية ما لم يطلب المستخدم لغة أخرى.'
            }
          ]
        },
        contents: trimmedHistory
      })
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Gemini API Error:', response.status, errText);
    return '❌ حدث خطأ أثناء التواصل مع خدمة الذكاء الاصطناعي، تحقق من صلاحية المفتاح أو حد الاستخدام.';
  }

  const data = await response.json();
  const reply =
    data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
    'لم أتمكن من صياغة رد الآن، حاول مرة أخرى.';

  trimmedHistory.push({
    role: 'model',
    parts: [{ text: reply }]
  });
  aiConversationHistory.set(channelId, trimmedHistory);

  return reply.length > 1950 ? `${reply.slice(0, 1950)}...` : reply;
}

async function testAIConnection(customPrompt = 'قل مرحباً في جملة قصيرة واحدة للتأكد من عمل الاتصال.') {
  const apiKey = CONFIG.aiApiKey;
  if (!apiKey) {
    return {
      ok: false,
      latencyMs: 0,
      message: '⚠️ المفتاح غير مضبوط (`GEMINI_API_KEY` أو `AI_API_KEY` فارغ).'
    };
  }

  const startedAt = Date.now();
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: customPrompt }]
            }
          ]
        })
      }
    );

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.error('AI Test Failed:', response.status, errText);
      return {
        ok: false,
        latencyMs,
        message: `❌ فشل الاتصال بالذكاء الاصطناعي (رمز الحالة: \`${response.status}\`). تحقق من صحة المفتاح أو حدود الاستخدام.`
      };
    }

    const data = await response.json();
    const reply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      'تم الاتصال لكن لم يرجع نص واضح.';

    return {
      ok: true,
      latencyMs,
      message: `✅ الاتصال بالذكاء الاصطناعي يعمل بنجاح!\n⏱️ سرعة الاستجابة: **${latencyMs}ms**\n💬 رد التجربة: ${reply}`
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    console.error('AI Test Network Error:', error);
    return {
      ok: false,
      latencyMs,
      message: `❌ تعذر الوصول إلى خدمة الذكاء الاصطناعي بسبب خطأ في الشبكة: \`${error.message}\``
    };
  }
}

// ==================== دالة توليد صورة الترحيب ====================
function drawAvatarClipPath(ctx, x, y, radius, style) {
  ctx.beginPath();
  if (style.avatarShape === 'rounded') {
    const size = radius * 2;
    const left = x - radius;
    const top = y - radius;
    const r = Math.min(style.cornerRadius, radius);

    ctx.moveTo(left + r, top);
    ctx.arcTo(left + size, top, left + size, top + size, r);
    ctx.arcTo(left + size, top + size, left, top + size, r);
    ctx.arcTo(left, top + size, left, top, r);
    ctx.arcTo(left, top, left + size, top, r);
    ctx.closePath();
  } else {
    ctx.arc(x, y, radius, 0, Math.PI * 2, true);
    ctx.closePath();
  }
}

async function generateWelcomeImage(member) {
  const style = CONFIG.welcomeStyle;
  const { width, height } = style;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  try {
    const bg = await loadImage(CONFIG.welcomeBgUrl);
    ctx.drawImage(bg, 0, 0, width, height);
  } catch {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#090d16');
    grad.addColorStop(1, '#1c1917');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.fillStyle = `rgba(0, 0, 0, ${style.overlayOpacity})`;
  ctx.fillRect(0, 0, width, height);

  const avatarUrl = member.user.displayAvatarURL({ extension: 'png', size: 512 });
  const avatar = await loadImage(avatarUrl);
  const { x, y, radius } = CONFIG.avatarBox;

  ctx.save();
  drawAvatarClipPath(ctx, x, y, radius, style);
  ctx.clip();
  ctx.drawImage(avatar, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();

  ctx.save();
  drawAvatarClipPath(ctx, x, y, radius, style);
  ctx.lineWidth = style.borderWidth;
  ctx.strokeStyle = style.borderColor;
  ctx.stroke();
  ctx.restore();

  const textBaseY = y + radius + 48;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px Sans';
  ctx.fillText(style.titleText, width / 2, textBaseY);

  ctx.fillStyle = style.accentColor;
  ctx.font = 'bold 28px Sans';
  ctx.fillText(
    `${member.user.username} • ${style.subtitlePrefix} #${member.guild.memberCount}`,
    width / 2,
    textBaseY + 42
  );

  return canvas.toBuffer('image/png');
}

async function sendWelcome(member, targetChannel = null) {
  const channel = targetChannel || member.guild.channels.cache.get(CONFIG.welcomeChannelId);
  if (!channel) return;

  const imageBuffer = await generateWelcomeImage(member);
  const embed = new EmbedBuilder()
    .setColor(CONFIG.welcomeStyle.borderColor)
    .setTitle('🎉 عضو جديد انضم إلينا!')
    .setDescription(
      `أهلاً وسهلاً بك يا ${member} في **${member.guild.name}**\nأنت العضو رقم **${member.guild.memberCount}**`
    )
    .setTimestamp();

  await channel.send({
    embeds: [embed],
    files: [{ attachment: imageBuffer, name: 'welcome.png' }]
  });
}

// ==================== قوائم الأوامر ====================
const funReplies = {
  حكم: 'الحكمة ضالة المؤمن، أنى وجدها فهو أحق بها.',
  نكتة: 'مرة واحد بخيل اشترى عدسة مكبرة عشان يشوف المصاريف الكبيرة صغيرة!',
  لو: 'لو كان بإمكانك السفر عبر الزمن، إلى أي حقبة ستذهب ولماذا؟',
  صراحة: 'ما أكثر شيء تندم عليه خلال السنة الماضية؟',
  معلومة: 'الأخطبوط يمتلك ثلاثة قلوب وتسعة أدمغة!'
};

const utilityCommands = {
  ping: (msg) => `🏓 سرعة استجابة البوت: **${client.ws.ping}ms**`,
  سيرفر: (msg) => `📊 اسم السيرفر: **${msg.guild.name}** | عدد الأعضاء: **${msg.guild.memberCount}**`,
  معلوماتي: (msg) => `👤 اسمك: **${msg.author.tag}** | الآيدي: \`${msg.author.id}\``,
  وقت: () => `🕒 الوقت الحالي: **${new Date().toLocaleString('ar-SA')}**`
};

const extraQuickCommands = {};
for (let i = 1; i <= 150; i++) {
  extraQuickCommands[`معلومة${i}`] = `💡 معلومة رقم #${i}: الاستمرارية اليومية تتفوق على الجهد المتقطع.`;
  extraQuickCommands[`تحفيز${i}`] = `🔥 رسالة تحفيز #${i}: ابدأ الآن ولا تنتظر الظروف المثالية.`;
  extraQuickCommands[`سؤال${i}`] = `❓ سؤال نقاش #${i}: ما المهارة التي تتمنى إتقانها هذا الشهر؟`;
}

// ==================== أحداث البوت ====================
client.once('ready', () => {
  console.log(`✅ تم تشغيل البوت بنجاح باسم: ${client.user.tag}`);
  client.user.setActivity(`${CONFIG.prefix}مساعدة | بوت عربي متكامل`);
});

client.on('guildMemberAdd', async (member) => {
  try {
    if (CONFIG.autoRoleId) {
      const role = member.guild.roles.cache.get(CONFIG.autoRoleId);
      if (role) await member.roles.add(role);
    }
    await sendWelcome(member);
    await sendLog(
      member.guild,
      '📥 دخول عضو جديد',
      `انضم ${member} (\`${member.user.tag}\`) إلى السيرفر.\nالعدد الإجمالي الآن: **${member.guild.memberCount}**`,
      '#10b981'
    );
  } catch (err) {
    console.error('خطأ أثناء معالجة دخول عضو جديد:', err);
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  // 1. نظام الحماية من السبام
  if (CONFIG.antiSpam.enabled && !message.member.permissions.has(PermissionFlagsBits.Administrator)) {
    const now = Date.now();
    const userTimestamps = spamTracker.get(message.author.id) || [];
    const recent = userTimestamps.filter((t) => now - t < CONFIG.antiSpam.timeWindowMs);
    recent.push(now);
    spamTracker.set(message.author.id, recent);

    if (recent.length > CONFIG.antiSpam.maxMessages) {
      await message.delete().catch(() => {});
      await message.channel
        .send(`⚠️ ${message.author} تم رصد إرسال متكرر سريع، يرجى التمهل.`)
        .then((m) => setTimeout(() => m.delete().catch(() => {}), 4000));
      return;
    }
  }

  // 2. روم الذكاء الاصطناعي الحقيقي
  if (CONFIG.aiChannelId && message.channel.id === CONFIG.aiChannelId && !message.content.startsWith(CONFIG.prefix)) {
    try {
      await message.channel.sendTyping();
      const aiReply = await askRealAI(message.channel.id, message.author.username, message.content);
      return message.reply(aiReply);
    } catch (error) {
      console.error('AI Channel Error:', error);
      return message.reply('❌ تعذر الحصول على رد من الذكاء الاصطناعي حالياً.');
    }
  }

  if (!message.content.startsWith(CONFIG.prefix)) return;

  const args = message.content.slice(CONFIG.prefix.length).trim().split(/\s+/);
  const command = args.shift().toLowerCase();

  // لوحة حالة البوت الاحترافية
  if (command === 'لوحة' || command === 'status' || command === 'حالة') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('refresh_status')
        .setLabel('تحديث الحالة')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('🔄'),
      new ButtonBuilder()
        .setCustomId('quick_ai_ping')
        .setLabel('فحص الذكاء الاصطناعي')
        .setStyle(ButtonStyle.Primary)
        .setEmoji('🤖')
    );

    return message.reply({ embeds: [buildStatusEmbed(client)], components: [row] });
  }

  // فحص حالة اتصال الذكاء الاصطناعي وتجربته
  if (command === 'فحص_ai' || command === 'testai') {
    const promptToTest =
      args.length > 0 ? args.join(' ') : 'قل مرحباً في جملة قصيرة واحدة للتأكد من عمل الاتصال.';

    const loadingMsg = await message.reply('🔄 جاري فحص الاتصال بالذكاء الاصطناعي وتجربته...');
    const result = await testAIConnection(promptToTest);

    const embed = new EmbedBuilder()
      .setColor(result.ok ? '#10b981' : '#ef4444')
      .setTitle(result.ok ? '🤖 حالة الذكاء الاصطناعي: متصل' : '🤖 حالة الذكاء الاصطناعي: خطأ')
      .setDescription(result.message)
      .setTimestamp();

    return loadingMsg.edit({ content: null, embeds: [embed] });
  }

  // تصفير ذاكرة محادثة الذكاء الاصطناعي
  if (command === 'تصفير_ai' || command === 'resetai') {
    if (aiConversationHistory.has(message.channel.id)) {
      aiConversationHistory.delete(message.channel.id);
    }
    const resetEmbed = new EmbedBuilder()
      .setColor('#10b981')
      .setTitle('🧹 تم تصفير ذاكرة المحادثة')
      .setDescription('بدأ الذكاء الاصطناعي جلسة جديدة تماماً في هذا الروم.');
    return message.reply({ embeds: [resetEmbed] });
  }

  // تجربة الترحيب فوراً
  if (command === 'تجربة_ترحيب' || command === 'testwelcome') {
    await sendWelcome(message.member, message.channel);
    return;
  }

  // لوحة التذاكر
  if (command === 'تيكت' || command === 'ticket') {
    const embed = new EmbedBuilder()
      .setColor('#3b82f6')
      .setTitle('🎫 نظام التذاكر والدعم الفني')
      .setDescription('اضغط على الزر بالأسفل لفتح تذكرة خاصة والتواصل مع الإدارة.');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('open_ticket')
        .setLabel('فتح تذكرة')
        .setStyle(ButtonStyle.Primary)
    );

    return message.channel.send({ embeds: [embed], components: [row] });
  }

  // إعلان
  if (command === 'اعلان') {
    if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return message.reply('❌ ليس لديك صلاحية لإرسال الإعلانات.');
    }
    const text = args.join(' ');
    if (!text) return message.reply(`اكتب نص الإعلان: \`${CONFIG.prefix}اعلان النص هنا\``);

    const embed = new EmbedBuilder()
      .setColor('#eab308')
      .setTitle('📢 إعلان هام')
      .setDescription(text)
      .setFooter({ text: `بواسطة ${message.author.username}` })
      .setTimestamp();

    return message.channel.send({ embeds: [embed] });
  }

  // إرسال رسالة خاصة لجميع الأعضاء (بتأخير آمن)
  if (command === 'رسالة_للجميع' || command === 'dmall') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return message.reply('❌ هذا الأمر متاح للإدارة العليا فقط.');
    }
    const broadcastMsg = args.join(' ');
    if (!broadcastMsg) return message.reply(`اكتب الرسالة: \`${CONFIG.prefix}dmall نص الرسالة\``);

    await message.guild.members.fetch();
    const targets = message.guild.members.cache.filter((m) => !m.user.bot);
    await message.reply(`⏳ جاري إرسال الرسالة إلى **${targets.size}** عضو بتأخير آمن...`);

    let sent = 0;
    for (const [, member] of targets) {
      try {
        await member.send(`📩 رسالة من **${message.guild.name}**:\n\n${broadcastMsg}`);
        sent++;
      } catch {
        // بعض الأعضاء يغلقون الرسائل الخاصة
      }
      await new Promise((r) => setTimeout(r, 1500));
    }

    return message.channel.send(`✅ اكتمل الإرسال! تم إيصال الرسالة إلى **${sent}** عضو.`);
  }

  // بان
  if (command === 'بان' || command === 'ban') {
    if (!message.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return message.reply('❌ ليس لديك صلاحية الحظر.');
    }
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ منشن العضو المراد حظره.');
    const reason = args.slice(1).join(' ') || 'لم يتم تحديد سبب';

    await target.ban({ reason });
    await sendLog(
      message.guild,
      '🔨 حظر عضو',
      `تم حظر **${target.user.tag}** بواسطة ${message.author}\nالسبب: ${reason}`,
      '#ef4444'
    );
    return message.reply(`🔨 تم حظر **${target.user.tag}** | السبب: ${reason}`);
  }

  // كيك
  if (command === 'كيك' || command === 'kick') {
    if (!message.member.permissions.has(PermissionFlagsBits.KickMembers)) {
      return message.reply('❌ ليس لديك صلاحية الطرد.');
    }
    const target = message.mentions.members.first();
    if (!target) return message.reply('❌ منشن العضو المراد طرده.');
    const reason = args.slice(1).join(' ') || 'لم يتم تحديد سبب';

    await target.kick(reason);
    await sendLog(
      message.guild,
      '👢 طرد عضو',
      `تم طرد **${target.user.tag}** بواسطة ${message.author}\nالسبب: ${reason}`,
      '#f97316'
    );
    return message.reply(`👢 تم طرد **${target.user.tag}** | السبب: ${reason}`);
  }

  // مسح الرسائل
  if (command === 'مسح' || command === 'clear') {
    if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return message.reply('❌ ليس لديك صلاحية مسح الرسائل.');
    }
    const amount = parseInt(args[0], 10);
    if (!amount || amount < 1 || amount > 100) {
      return message.reply('❌ حدد رقماً بين 1 و 100.');
    }
    await message.channel.bulkDelete(amount, true);
    await sendLog(
      message.guild,
      '🧹 مسح رسائل',
      `تم مسح **${amount}** رسالة في ${message.channel} بواسطة ${message.author}`,
      '#3b82f6'
    );
    return message.channel
      .send(`🧹 تم مسح **${amount}** رسالة.`)
      .then((m) => setTimeout(() => m.delete().catch(() => {}), 3000));
  }

  if (funReplies[command]) return message.reply(funReplies[command]);
  if (utilityCommands[command]) return message.reply(utilityCommands[command](message));
  if (extraQuickCommands[command]) return message.reply(extraQuickCommands[command]);

  if (command === 'مساعدة' || command === 'help') {
    const helpEmbed = new EmbedBuilder()
      .setColor('#d4af37')
      .setTitle('📜 قائمة أوامر البوت المتكامل')
      .setDescription(
        `**الإدارة والحماية:**\n` +
          `\`${CONFIG.prefix}بان @عضو\` | \`${CONFIG.prefix}كيك @عضو\` | \`${CONFIG.prefix}مسح 10\` | \`${CONFIG.prefix}اعلان نص\` | \`${CONFIG.prefix}dmall نص\`\n\n` +
          `**اللوحة والتذاكر والذكاء الاصطناعي:**\n` +
          `\`${CONFIG.prefix}لوحة\` | \`${CONFIG.prefix}فحص_ai\` | \`${CONFIG.prefix}تصفير_ai\` | \`${CONFIG.prefix}تجربة_ترحيب\` | \`${CONFIG.prefix}تيكت\`\n\n` +
          `**الخدمات والترفيه:**\n` +
          `\`${CONFIG.prefix}ping\` | \`${CONFIG.prefix}سيرفر\` | \`${CONFIG.prefix}معلوماتي\` | \`${CONFIG.prefix}حكم\` | \`${CONFIG.prefix}نكتة\` | \`${CONFIG.prefix}لو\` | \`${CONFIG.prefix}صراحة\` | \`${CONFIG.prefix}معلومة\`\n` +
          `بالإضافة إلى مجموعات الأوامر المرقمة (\`معلومة1..150\`، \`تحفيز1..150\`، \`سؤال1..150\`).`
      );
    return message.reply({ embeds: [helpEmbed] });
  }
});

// ==================== التفاعل مع الأزرار ====================
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;

  if (interaction.customId === 'refresh_status') {
    return interaction.update({ embeds: [buildStatusEmbed(client)] });
  }

  if (interaction.customId === 'quick_ai_ping') {
    await interaction.deferReply({ ephemeral: true });
    const result = await testAIConnection('قل: النظام يعمل بكفاءة عالية.');
    return interaction.editReply({ content: result.message });
  }

  if (interaction.customId === 'open_ticket') {
    const channelName = `ticket-${interaction.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '');
    const existing = interaction.guild.channels.cache.find((c) => c.name === channelName);
    if (existing) {
      return interaction.reply({ content: `❌ لديك تذكرة مفتوحة بالفعل: ${existing}`, ephemeral: true });
    }

    const ticketChannel = await interaction.guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: CONFIG.ticketCategoryId || null,
      permissionOverwrites: [
        {
          id: interaction.guild.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: interaction.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        }
      ]
    });

    const closeRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('close_ticket')
        .setLabel('إغلاق التذكرة')
        .setStyle(ButtonStyle.Danger)
    );

    await ticketChannel.send({
      content: `أهلاً بك ${interaction.user}، سيقوم فريق الإدارة بالرد عليك قريباً.`,
      components: [closeRow]
    });

    await sendLog(
      interaction.guild,
      '🎫 فتح تذكرة جديدة',
      `فتح ${interaction.user} التذكرة ${ticketChannel}`,
      '#3b82f6'
    );

    return interaction.reply({ content: `✅ تم إنشاء تذكرتك: ${ticketChannel}`, ephemeral: true });
  }

  if (interaction.customId === 'close_ticket') {
    await sendLog(
      interaction.guild,
      '🔒 إغلاق تذكرة',
      `تم إغلاق التذكرة \`${interaction.channel.name}\` بواسطة ${interaction.user}`,
      '#64748b'
    );
    await interaction.reply('🔒 سيتم إغلاق التذكرة خلال 3 ثوانٍ...');
    setTimeout(() => {
      interaction.channel.delete().catch(() => {});
    }, 3000);
  }
});

// ==================== حماية من الكراش ====================
process.on('unhandledRejection', (reason) => {
  console.error('[Anti-Crash] Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[Anti-Crash] Uncaught Exception:', err);
});

client.login(CONFIG.token);
