import "@std/dotenv/load";
import { t } from "try";
import {
  Client,
  GroupDMChannel,
  Message,
  PartialMessage,
  WebEmbed,
} from "discord.js-selfbot-v13";
import { cleanMessage, DatabaseWrapper } from "./utils.ts";

const fedId = Deno.env.get("CHANNEL_ID_TO_FED");
const forwardId = Deno.env.get("CHANNEL_ID_TO_FORWARD");
if (!fedId || !forwardId) {
  throw new Error(
    "CHANNEL_ID_TO_FED or CHANNEL_ID_TO_FORWARD is not defined, please define them in a .env file",
  );
}

const bot = new Client();
const db = new DatabaseWrapper();
const fedChannel = await bot.channels.fetch(fedId) as GroupDMChannel;
const forwardChannel = await bot.channels.fetch(forwardId) as GroupDMChannel;

bot.on("ready", () => {
  console.log(`Logged in as ${bot.user.tag} (ID: ${bot.user.id})`);
});

bot.on("messageCreate", async (message: Message | PartialMessage) => {
  if (message.author?.id === bot.user?.id) return;
  // do not respond to webhooks to avoid the incident of 10/15/2024
  if (message.webhookId) return;
  if (message.channelId === fedId) {
    const forwardedMessage = await handleMessageFedding(message);
    db.save(message.id, forwardedMessage?.id);
    return;
  }

  if (message.channelId === forwardId && Deno.env.get("MESSAGES_ENABLED")) {
    if (forwardChannel.type === "GROUP_DM") {
      handleMessages(message, "", "");
      return;
    }

    if (message.content?.startsWith("!send")) {
      handleMessages(message, "!send", `<@${message.author.id}>`);
    }

    if (
      message.content?.startsWith("!anon") &&
      Deno.env.get("ANON_ENABLED") === "true"
    ) {
      handleMessages(message, "!anon", "🕵️");
    }
  }
});

bot.on(
  "messageUpdate",
  async (
    oldMessage: Message | PartialMessage,
    newMessage: Message | PartialMessage,
  ) => {
    if (newMessage.author?.id === bot.user?.id) return;
    if (newMessage?.webhookId) return;
    if (newMessage?.channelId !== fedId) return;
    const id = db.get(oldMessage.id);
    if (id) {
      const message = await handleMessageFedding(newMessage, id);
      db.save(oldMessage.id, message?.id);
      return;
    }
  },
);

bot.on("messageDelete", (data: Message | PartialMessage) => {
  if (data.author?.id === bot.user?.id) return;
  if (data?.webhookId) return;
  if (data?.channelId !== fedId) return;
  const id = db.get(data.id);
  if (id) {
    forwardChannel.messages.delete(id);
    db.delete(data.id);
    return;
  }
});

bot.login(Deno.env.get("DISCORD_TOKEN") as string);

async function handleMessages(
  data: Message<boolean>,
  slice: string,
  decorator: string,
) {
  const messageContent = `${data.content.slice(slice.length + 1)}`;
  let repliedMessage;
  if (data.type === "REPLY" && data.reference?.messageId) {
    const id = db.getHookId(data.reference?.messageId);
    if (id) {
      repliedMessage = await fedChannel.messages.fetch(
        id,
      );
    }
  }
  repliedMessage
    ? repliedMessage.reply(
      messageContent,
    )
    : fedChannel.send(
      messageContent,
    );
  if (data.attachments.size !== 0) {
    data.attachments.forEach((attachment: { url: string }) => {
      const message = `${decorator} » ${attachment.url}`;
      fedChannel.send(
        message,
      );
    });
  }
  data.react("✅");
}

async function handleMessageFedding(
  data: Message<boolean> | PartialMessage,
  edit?: string,
): Promise<Message | undefined> {
  let repliedMessage;
  const embeds: WebEmbed[] = [];

  if (data.type === "CHANNEL_ICON_CHANGE") {
    console.log(data)
    embeds.push(
      new WebEmbed()
        .setAuthor({
          name: data.author.username,
          iconURL: data.author.displayAvatarURL(),
        })
        .setTitle("GC Icon changed")
        .setDescription("GC Icon changed to whatever this is")
        .setImage(fedChannel.iconURL() || "")
        .setColor("GREEN"),
    );
  }

  if (data.type === "CHANNEL_NAME_CHANGE") {
    embeds.push(
      new WebEmbed()
        .setAuthor({
          name: data.author.username,
          iconURL: data.author.displayAvatarURL(),
        })
        .setTitle("GC Name changed")
        .setDescription(data.content)
        .setColor("GREEN"),
    );
  }

  if (data.type === "RECIPIENT_ADD") {
    const user = data.mentions.users.first();
    if (!user) return;
    embeds.push(
      new WebEmbed()
        .setAuthor({
          name: data.author.username,
          iconURL: data.author.displayAvatarURL(),
        })
        .setTitle("Added user")
        .setDescription(`${user.username} was Added to the GC`)
        .setColor("GREEN"),
    );
  }

  if (data.type === "RECIPIENT_REMOVE") {
    const user = data.mentions.users.first();
    if (!user) return;
    embeds.push(
      new WebEmbed()
        .setAuthor({
          name: data.author.username,
          iconURL: data.author.displayAvatarURL(),
        })
        .setTitle("Removed user")
        .setDescription(`${user.username} was removed from the GC`)
        .setColor("RED"),
    );
  }

  const cleaned = cleanMessage(data.content || "");
  if (cleaned.length) {
    const message = cleaned.length > 2000 ? cleaned.slice(0, 2000) : cleaned;
    const noContentMessage = embeds.length
      ? ""
      : `SHaboom booom (this is from the bot, most likely an unhandled message event [${data.type}])`;
    const messageEmbed = new WebEmbed()
      .setAuthor({
        name: data.author!.username,
        iconURL: data.author!.displayAvatarURL(),
      })
      .setDescription(message || noContentMessage)
      .setColor(0x00ff00);
    embeds.unshift(messageEmbed);
  }

  for (const attachment of data.attachments.values()) {
    if (!attachment || !attachment.contentType) return;
    if (attachment.contentType.includes("image")) {
      embeds.push(
        new WebEmbed()
          .setAuthor({
            name: data.author!.username,
            iconURL: data.author!.displayAvatarURL(),
          })
          .setTitle(attachment.name || "Image")
          .setImage(attachment.url)
          .setColor(0x00ff00),
      );
      continue;
    } else if (attachment.contentType.includes("video")) {
      embeds.push(
        new WebEmbed()
          .setAuthor({
            name: data.author!.username,
            iconURL: data.author!.displayAvatarURL(),
          })
          .setTitle(attachment.name || "Video")
          .setVideo(attachment.url)
          .setColor(0x00ff00),
      );
      continue;
    } else {
      embeds.push(
        new WebEmbed()
          .setAuthor({
            name: data.author!.username,
            iconURL: data.author!.displayAvatarURL(),
          })
          .setTitle(attachment.name || "Attachment")
          .setURL(attachment.url)
          .setColor(0x00ff00),
      );
    }
  }

  const embedStrings: string[] = [];
  embeds.forEach((embed, index) => {
    embedStrings.push(`[Embed ${index + 1}](${embed.toString()})`);
  });
  const options = {
    content: embedStrings.join("\n"),
    allowedMentions: {
      roles: [],
      users: [],
    },
  };
  if (edit) {
    return await forwardChannel.messages.edit(edit, options);
  }
  return await forwardChannel.send(options);
}
