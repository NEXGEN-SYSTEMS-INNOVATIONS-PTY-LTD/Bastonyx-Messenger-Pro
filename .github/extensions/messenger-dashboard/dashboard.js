const conversations = [
  {
    id: "avery",
    name: "Avery Stone",
    initials: "AS",
    preview: "The encrypted backup is ready.",
    unread: 2,
    status: "Online",
    messages: [
      { body: "I reviewed the backup export.", outgoing: false, time: "9:42 AM" },
      { body: "Was the recovery file encrypted locally?", outgoing: true, time: "9:44 AM" },
      { body: "Yes. The encrypted backup is ready.", outgoing: false, time: "9:46 AM" },
    ],
  },
  {
    id: "nora",
    name: "Nora Williams",
    initials: "NW",
    preview: "Sent you 3 files.",
    unread: 1,
    status: "Away",
    messages: [
      { body: "The project files are in the shared folder.", outgoing: false, time: "8:15 AM" },
      { body: "I will review them after stand-up.", outgoing: true, time: "8:18 AM" },
      { body: "Sent you 3 files.", outgoing: false, time: "8:20 AM" },
    ],
  },
  {
    id: "team",
    name: "Project Team",
    initials: "PT",
    preview: "Milo: The release is on track.",
    unread: 0,
    status: "5 members",
    messages: [
      { body: "Milo: The release is on track.", outgoing: false, time: "Yesterday" },
      { body: "Great. I will prepare the release notes.", outgoing: true, time: "Yesterday" },
    ],
  },
  {
    id: "chloe",
    name: "Chloe Kim",
    initials: "CK",
    preview: "Let's catch up this week.",
    unread: 0,
    status: "Offline",
    messages: [
      { body: "Let's catch up this week.", outgoing: false, time: "Monday" },
      { body: "Tuesday afternoon works for me.", outgoing: true, time: "Monday" },
    ],
  },
];

const contacts = [
  { name: "Avery Stone", handle: "@avery", initials: "AS" },
  { name: "Nora Williams", handle: "@nora", initials: "NW" },
  { name: "Milo Carter", handle: "@milo", initials: "MC" },
  { name: "Chloe Kim", handle: "@chloe", initials: "CK" },
  { name: "Sam Rivera", handle: "@sam", initials: "SR" },
];

const conversationList = document.querySelector("#conversation-list");
const contactList = document.querySelector("#contact-list");
const messageList = document.querySelector("#message-list");
const searchInput = document.querySelector("#conversation-search");
const noResults = document.querySelector("#no-results");
const visibleCount = document.querySelector("#visible-count");
const threadHeading = document.querySelector("#thread-heading");
const threadStatus = document.querySelector("#thread-status");
const liveStatus = document.querySelector("#live-status");

let selectedId = "avery";
let announceTimer;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function announce(message) {
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    liveStatus.textContent = message;
  }, 500);
}

function renderContacts() {
  contactList.innerHTML = contacts.map((contact) => `
    <li class="contact-row">
      <span class="avatar" aria-hidden="true">${escapeHtml(contact.initials)}</span>
      <div>
        <strong>${escapeHtml(contact.name)}</strong>
        <span>${escapeHtml(contact.handle)}</span>
      </div>
    </li>
  `).join("");
}

function renderMessages(conversation) {
  threadHeading.textContent = conversation.name;
  threadStatus.textContent = conversation.status;
  messageList.setAttribute("aria-label", `Messages with ${conversation.name}`);
  messageList.innerHTML = conversation.messages.map((message) => `
    <li class="message${message.outgoing ? " is-outgoing" : ""}">
      ${escapeHtml(message.body)}
      <time>${escapeHtml(message.time)}</time>
    </li>
  `).join("");
  messageList.scrollTop = messageList.scrollHeight;
}

function selectConversation(id, shouldAnnounce = true) {
  const conversation = conversations.find((item) => item.id === id);
  if (!conversation) return;

  selectedId = id;
  conversation.unread = 0;
  renderConversations(searchInput.value);
  renderMessages(conversation);
  if (shouldAnnounce) announce(`Conversation with ${conversation.name} selected`);
}

function renderConversations(query) {
  const normalized = query.trim().toLowerCase();
  const matches = conversations.filter((conversation) => {
    if (!normalized) return true;
    return conversation.name.toLowerCase().includes(normalized)
      || conversation.preview.toLowerCase().includes(normalized)
      || conversation.messages.some((message) => message.body.toLowerCase().includes(normalized));
  });

  visibleCount.textContent = `${matches.length} shown`;
  noResults.hidden = matches.length !== 0;

  conversationList.innerHTML = matches.map((conversation) => `
    <li class="conversation-item">
      <button
        class="conversation-button${conversation.id === selectedId ? " is-selected" : ""}"
        type="button"
        data-conversation-id="${conversation.id}"
        ${conversation.id === selectedId ? 'aria-current="true"' : ""}
      >
        <span class="avatar" aria-hidden="true">${escapeHtml(conversation.initials)}</span>
        <span class="conversation-copy">
          <strong>${escapeHtml(conversation.name)}</strong>
          <span>${escapeHtml(conversation.preview)}</span>
        </span>
        ${conversation.unread ? `<span class="unread-badge" aria-label="${conversation.unread} unread messages">${conversation.unread}</span>` : ""}
      </button>
    </li>
  `).join("");

  conversationList.querySelectorAll("[data-conversation-id]").forEach((button) => {
    button.addEventListener("click", () => selectConversation(button.dataset.conversationId));
  });
}

conversationList.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = [...conversationList.querySelectorAll("[data-conversation-id]")];
  const currentIndex = buttons.indexOf(document.activeElement);
  if (currentIndex < 0) return;
  event.preventDefault();
  const direction = event.key === "ArrowDown" ? 1 : -1;
  const nextIndex = Math.max(0, Math.min(buttons.length - 1, currentIndex + direction));
  buttons[nextIndex].focus();
});

searchInput.addEventListener("input", () => {
  renderConversations(searchInput.value);
  window.clearTimeout(searchInput._announcementTimer);
  searchInput._announcementTimer = window.setTimeout(() => {
    const count = [...conversationList.querySelectorAll("[data-conversation-id]")].length;
    announce(count === 1 ? "1 conversation found" : `${count} conversations found`);
  }, 500);
});

document.querySelectorAll("[data-scroll-target]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelector(`#${button.dataset.scrollTarget}`)?.scrollIntoView();
  });
});

renderContacts();
renderConversations("");
renderMessages(conversations[0]);
