"use strict";

const STORAGE_KEY = "localEncryptedVaultDemo.v1";
const VERSION = 1;
const AAD = new TextEncoder().encode("local-encrypted-vault-demo-v1");
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const dataField = document.querySelector("#vault-data");
const createButton = document.querySelector("#create-vault");
const unlockButton = document.querySelector("#unlock-vault");
const deleteButton = document.querySelector("#delete-vault");
const status = document.querySelector("#status");

function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

function encodeBytes(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeBytes(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function deriveEncryptionKey(prfOutput, salt) {
  try {
    const keyMaterial = await crypto.subtle.importKey("raw", prfOutput, "HKDF", false, [
      "deriveKey",
    ]);
    return await crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt, info: AAD },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    prfOutput.fill(0);
  }
}

async function getPrfOutput(credentialId, prfSalt) {
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      rpId: location.hostname,
      allowCredentials: [{ type: "public-key", id: credentialId }],
      userVerification: "required",
      timeout: 60_000,
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  });

  const output = credential?.getClientExtensionResults()?.prf?.results?.first;
  if (!output) {
    throw new Error(
      "This browser or authenticator does not support the WebAuthn PRF extension required by this demo.",
    );
  }
  return new Uint8Array(output);
}

async function encryptVault(plaintext, prfOutput, kdfSalt) {
  const key = await deriveEncryptionKey(prfOutput, kdfSalt);
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: AAD },
    key,
    encoder.encode(plaintext),
  );
  return { iv: encodeBytes(iv), ciphertext: encodeBytes(ciphertext) };
}

async function decryptVault(record, prfOutput) {
  if (record.version !== VERSION) {
    throw new Error(`Unsupported vault version: ${record.version}`);
  }

  const key = await deriveEncryptionKey(prfOutput, decodeBytes(record.kdfSalt));
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decodeBytes(record.iv),
      additionalData: AAD,
    },
    key,
    decodeBytes(record.ciphertext),
  );
  return decoder.decode(plaintext);
}

function setStatus(message) {
  status.textContent = message;
}

function readVault() {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved ? JSON.parse(saved) : null;
}

function updateVaultControls(record) {
  unlockButton.disabled = !record;
  deleteButton.disabled = !record;
  deleteButton.hidden = !record;
}

async function createVault() {
  if (readVault()) {
    throw new Error("A vault already exists. Delete it before creating another.");
  }
  const plaintext = dataField.value;
  if (!plaintext) {
    throw new Error("Enter a non-sensitive test note before creating a vault.");
  }
  if (!window.PublicKeyCredential || !navigator.credentials) {
    throw new Error("This browser does not provide the required WebAuthn API.");
  }

  const prfSalt = randomBytes(32);
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { id: location.hostname, name: "Local Encrypted Vault Demo" },
      user: {
        id: randomBytes(32),
        name: "local-vault-demo-user",
        displayName: "Local Vault Demo",
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "required",
        userVerification: "required",
      },
      attestation: "none",
      timeout: 60_000,
      extensions: { prf: {} },
    },
  });

  if (!credential) {
    throw new Error("The authenticator did not create a credential.");
  }

  const prfOutput = await getPrfOutput(credential.rawId, prfSalt);
  const kdfSalt = randomBytes(32);
  const encrypted = await encryptVault(plaintext, prfOutput, kdfSalt);
  const record = {
    version: VERSION,
    credentialId: encodeBytes(credential.rawId),
    prfSalt: encodeBytes(prfSalt),
    kdfSalt: encodeBytes(kdfSalt),
    ...encrypted,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  dataField.value = "";
  updateVaultControls(record);
  setStatus("Vault encrypted and saved in this browser profile.");
}

async function unlockVault() {
  const record = readVault();
  if (!record) {
    throw new Error("No vault is saved in this browser profile.");
  }

  const prfOutput = await getPrfOutput(
    decodeBytes(record.credentialId),
    decodeBytes(record.prfSalt),
  );
  dataField.value = await decryptVault(record, prfOutput);
  setStatus("Vault unlocked. Close this page to clear the contents from view.");
}

function deleteVault() {
  if (!readVault()) {
    throw new Error("No vault is saved in this browser profile.");
  }
  if (!window.confirm("Delete the saved encrypted vault from this browser?")) {
    setStatus("Delete cancelled.");
    return;
  }

  localStorage.removeItem(STORAGE_KEY);
  dataField.value = "";
  updateVaultControls(null);
  setStatus("Saved encrypted vault deleted.");
}

async function run(action) {
  createButton.disabled = true;
  unlockButton.disabled = true;
  deleteButton.disabled = true;
  setStatus("Waiting for device verification...");
  try {
    await action();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "The operation failed.");
  } finally {
    const record = readVault();
    createButton.disabled = Boolean(record);
    updateVaultControls(record);
  }
}

createButton.addEventListener("click", () => run(createVault));
unlockButton.addEventListener("click", () => run(unlockVault));
deleteButton.addEventListener("click", () => run(deleteVault));

try {
  const record = readVault();
  createButton.disabled = Boolean(record);
  updateVaultControls(record);
  if (record) {
    setStatus("An encrypted demo vault is saved in this browser profile.");
  }
} catch (error) {
  createButton.disabled = true;
  unlockButton.disabled = true;
  deleteButton.disabled = true;
  setStatus(error instanceof Error ? error.message : "Could not read the saved vault.");
}
