// ==================
// Firebase setup
// ==================
const firebaseConfig = {
  apiKey: "AIzaSyBeDY6xtkdjVTUtVIyoO98fIYjHh36vg4w",
  authDomain: "chat-app-7a438.firebaseapp.com",
  projectId: "chat-app-7a438",
  storageBucket: "chat-app-7a438.firebasestorage.app",
  messagingSenderId: "951068209827",
  appId: "1:951068209827:web:e8f92946c3e45ed47c0516"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// DOM elements
let username = "";
let userId = null;
let currentFriendId = null;

const loginDiv = document.getElementById("login");
const appDiv = document.getElementById("app");
const friendsListDiv = document.getElementById("friendsList");
const chatWith = document.getElementById("chatWith");
const messagesDiv = document.getElementById("messages");
const messageInput = document.getElementById("messageInput");
const remoteAudio = document.getElementById("remoteAudio");
const userIdDisplay = document.getElementById("userIdDisplay");

// ==================
// Check saved username
// ==================
const savedUsername = localStorage.getItem("miniWhatsAppUsername");
const savedUserId = localStorage.getItem("miniWhatsAppUserId");
const savedTheme = localStorage.getItem("miniWhatsAppTheme");

if(savedUsername && savedUserId){
    username = savedUsername;
    userId = savedUserId;
    loginDiv.style.display = "none";
    appDiv.style.display = "flex";
    loadFriends();
    if(savedTheme === "dark") document.body.classList.add("dark");
}

userIdDisplay.textContent = userId || "";

// ==================
// Login
// ==================
document.getElementById("loginBtn").addEventListener("click", () => {
  const name = document.getElementById("username").value.trim();
  if(!name) return alert("Enter your name");
  username = name;
  userId = Math.random().toString(36).substr(2, 9);

  localStorage.setItem("miniWhatsAppUsername", username);
  localStorage.setItem("miniWhatsAppUserId", userId);

  db.ref("users/" + userId).set({ username });

  loginDiv.style.display = "none";
  appDiv.style.display = "flex";
  userIdDisplay.textContent = userId;

  loadFriends();
});

// ==================
// Settings buttons
// ==================
document.getElementById("logoutBtn").addEventListener("click", () => {
  localStorage.removeItem("miniWhatsAppUsername");
  localStorage.removeItem("miniWhatsAppUserId");
  location.reload();
});

document.getElementById("changeUsernameBtn").addEventListener("click", () => {
  const newName = prompt("Enter new username:", username);
  if(!newName) return;
  username = newName;
  localStorage.setItem("miniWhatsAppUsername", username);
  db.ref("users/" + userId).update({ username });
  loadFriends();
});

document.getElementById("toggleThemeBtn").addEventListener("click", () => {
  document.body.classList.toggle("dark");
  const theme = document.body.classList.contains("dark") ? "dark" : "light";
  localStorage.setItem("miniWhatsAppTheme", theme);
});

document.getElementById("clearChatsBtn").addEventListener("click", () => {
  if(!confirm("Clear all chats?")) return;
  db.ref("messages").remove();
  messagesDiv.innerHTML = "";
});

// ==================
// Add Friend
// ==================
document.getElementById("addFriendBtn").addEventListener("click", () => {
  const friendName = document.getElementById("addFriendInput").value.trim();
  if(!friendName) return alert("Enter a friend's name");

  db.ref("users").orderByChild("username").equalTo(friendName).once("value", snapshot => {
    if(snapshot.exists()){
      snapshot.forEach(child => {
        const friendId = child.key;
        if(friendId === userId) return alert("You cannot add yourself");

        db.ref(`friends/${userId}/${friendId}`).set({ username: friendName });
        db.ref(`friends/${friendId}/${userId}`).set({ username: username });

        alert(`${friendName} added!`);
        loadFriends();
      });
    } else {
      alert("User not found");
    }
  });
});

// ==================
// Load Friends
// ==================
function loadFriends() {
  db.ref(`friends/${userId}`).on("value", snapshot => {
    friendsListDiv.innerHTML = "";
    snapshot.forEach(child => {
      const friend = child.val();
      const friendId = child.key;
      const div = document.createElement("div");
      div.textContent = friend.username;
      div.onclick = () => selectFriend(friendId, friend.username);
      friendsListDiv.appendChild(div);
    });
  });
}

// ==================
// Select Friend
// ==================
function selectFriend(friendId, friendName) {
  currentFriendId = friendId;
  chatWith.textContent = "Chat with " + friendName;
  messagesDiv.innerHTML = "";
  listenMessages();
}

// ==================
// Chat
// ==================
document.getElementById("sendBtn").addEventListener("click", () => {
  if(!currentFriendId) return alert("Select a friend!");
  const msg = messageInput.value.trim();
  if(!msg) return;

  const chatId = [userId, currentFriendId].sort().join("_");

  db.ref(`messages/${chatId}`).push({
    sender: username,
    message: msg,
    timestamp: Date.now()
  });
  messageInput.value = "";
});

function listenMessages() {
  if(!currentFriendId) return;
  const chatId = [userId, currentFriendId].sort().join("_");
  db.ref(`messages/${chatId}`).on("child_added", snapshot => {
    const msg = snapshot.val();
    const div = document.createElement("div");
    div.textContent = `${msg.sender}: ${msg.message}`;
    messagesDiv.appendChild(div);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  });
}

// ==================
// Voice Call
// ==================
let localStream = null;
let peerConnection = null;
const config = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

document.getElementById("callBtn").addEventListener("click", async () => {
  if(!currentFriendId) return alert("Select a friend!");
  await startCall(currentFriendId);
});

async function startCall(friendId){
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  peerConnection = new RTCPeerConnection(config);
  localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
  peerConnection.ontrack = e => { remoteAudio.srcObject = e.streams[0]; };

  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);

  db.ref(`calls/${friendId}/${userId}`).set({ sdp: offer.sdp, from: userId });

  db.ref(`calls/${userId}/${friendId}`).on("value", async snapshot => {
    const data = snapshot.val();
    if(!data) return;
    const answerDesc = new RTCSessionDescription({ type: "answer", sdp: data.sdp });
    await peerConnection.setRemoteDescription(answerDesc);
  });
}

// ==================
// Auto-answer incoming calls
// ==================
db.ref(`calls/${userId}`).on("child_added", async snapshot => {
  const callData = snapshot.val();
  const callerId = snapshot.key;
  if(!callData || !callData.sdp) return;
  if(peerConnection) return;

  localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  peerConnection = new RTCPeerConnection(config);
  localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
  peerConnection.ontrack = e => { remoteAudio.srcObject = e.streams[0]; };

  const offerDesc = new RTCSessionDescription({ type: "offer", sdp: callData.sdp });
  await peerConnection.setRemoteDescription(offerDesc);

  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);

  db.ref(`calls/${callerId}/${userId}`).set({ sdp: answer.sdp });
});
