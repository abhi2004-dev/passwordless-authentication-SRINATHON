const express = require('express');
const session = require('express-session');
const { 
  generateRegistrationOptions, 
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse
} = require('@simplewebauthn/server');
const fs = require('fs/promises');

const app = express();
const PORT = 3000;

app.use(express.static('./public'));
app.use(express.json());

// Session setup is CRITICAL for maintaining user identity after login.
app.use(session({
  secret: 'super-secret-key-123',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false } 
}));

let users = {};
let challenges = {};

const RP_ID = 'localhost';
const RP_NAME = 'Password-less Demo';
const ORIGIN = `http://${RP_ID}:${PORT}`;

function base64URLToBuffer(base64URL) {
  if (!base64URL) throw new Error('base64URL missing');
  if (Buffer.isBuffer(base64URL)) return base64URL;
  if (base64URL instanceof ArrayBuffer || base64URL instanceof Uint8Array) return Buffer.from(base64URL);
  if (typeof base64URL === 'object' && typeof base64URL.id !== 'undefined') return base64URLToBuffer(base64URL.id);
  if (typeof base64URL === 'string') {
    const base64 = base64URL.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64.padEnd(base64.length + padLength, '=');
    return Buffer.from(padded, 'base64');
  }
  throw new Error(`Invalid type for base64URL: ${typeof base64URL}`);
}

async function loadUsers() {
  try {
    const data = await fs.readFile('./data/users.json', 'utf8');
    users = JSON.parse(data);
    console.log('Users loaded from users.json');
  } catch {
    console.log('users.json not found or empty, starting new.');
    users = {};
  }
}

async function saveUsers() {
  await fs.writeFile('./data/users.json', JSON.stringify(users, null, 2));
}

function findUserByUsername(username) {
    return users[username]; 
}

// --- Registration Challenge (Platform Authenticator Enforced) ---
app.post('/register/challenge', async (req, res) => {
    const { username } = req.body;
    if (findUserByUsername(username)) {
        return res.status(409).json({ message: 'Username already taken' });
    }
    const excludeCredentials = []; 
    const options = await generateRegistrationOptions({ 
        rpID: RP_ID, 
        rpName: RP_NAME, 
        userName: username,
        attestationType: 'none',
        excludeCredentials,
        authenticatorSelection: {
            authenticatorAttachment: 'platform', 
            residentKey: 'required', 
            requireResidentKey: true,
            userVerification: 'preferred' 
        }
    });
    challenges[username] = typeof options.challenge === 'string'
        ? options.challenge
        : Buffer.from(options.challenge).toString('base64url');
    res.json(options);
});

app.post('/register/verify', async (req, res) => {
    const { username, deviceName, cred } = req.body;
    if (!challenges[username]) {
        return res.status(404).json({ message: 'No active registration challenge found' });
    }
    try {
        const verification = await verifyRegistrationResponse({
            response: cred,
            expectedChallenge: challenges[username],
            expectedOrigin: ORIGIN,
            expectedRPID: RP_ID,
        });

        if (verification.verified && verification.registrationInfo && verification.registrationInfo.credential) {
            let rawId = verification.registrationInfo.credential.id;
            if (Buffer.isBuffer(rawId)) rawId = rawId.toString('base64url');

            if (!users[username]) {
                users[username] = { username, devices: [] };
            }
            if (!users[username].devices.some(d => d.id === rawId)) {
                users[username].devices.push({
                    id: typeof rawId === 'string' ? rawId : Buffer.from(rawId).toString('base64url'),
                    publicKey: Buffer.from(verification.registrationInfo.credential.publicKey).toString('base64url'),
                    counter: verification.registrationInfo.credential.counter,
                    name: deviceName,
                    registered: true,
                    lastSeen: new Date().toISOString()
                });
                await saveUsers();
            }
        }
        delete challenges[username];
        res.json({ success: true });
    } catch (error) {
        delete challenges[username];
        res.status(400).json({ message: error.message || 'Registration verification failed' });
    }
});

// --- Login Challenge (Platform Authenticator Enforced) ---
app.post('/login/challenge', async (req, res) => {
    const { username } = req.body;
    const user = findUserByUsername(username);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const allowCredentials = user.devices.map(dev => ({
        id: dev.id,
        type: 'public-key'
    }));

    const options = await generateAuthenticationOptions({
        rpID: RP_ID,
        allowCredentials,
        authenticatorSelection: {
            authenticatorAttachment: 'platform', 
        },
        userVerification: 'preferred' 
    });

    challenges[username] = typeof options.challenge === 'string'
        ? options.challenge
        : Buffer.from(options.challenge).toString('base64url');
    res.json(options);
});

app.post('/login/verify', async (req, res) => {
    const { username, assertion } = req.body;
    const user = findUserByUsername(username);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const device = user.devices.find(dev => dev.id === assertion.id);
    if (!device) return res.status(404).json({ message: 'Device not registered' });

    try {
        const verification = await verifyAuthenticationResponse({
            response: assertion,
            expectedChallenge: challenges[username],
            expectedOrigin: ORIGIN,
            expectedRPID: RP_ID,
            credential: {
                id: device.id,
                publicKey: base64URLToBuffer(device.publicKey),
                counter: device.counter,
            }
        });

        if (verification.verified) {
            device.counter = verification.authenticationInfo.newCounter;
            device.lastSeen = new Date().toISOString(); 
            await saveUsers();
            req.session.username = username; 
        }
        delete challenges[username];
        res.json({ success: verification.verified });
    } catch (err) {
        delete challenges[username];
        res.status(400).json({ message: err.message });
    }
});

// --- New Device Approval Flow (Core Fixes Here) ---

app.post('/request-approval', (req, res) => {
    const { username } = req.body;
    if (!findUserByUsername(username)) return res.status(404).json({ message: 'User not found' });
    
    console.log(`>>> SIMULATION: Approval request for user '${username}' initiated.\n`);
    
    res.json({ success: true, message: "Approval initiated." });
});

app.post('/approval-status', (req, res) => {
    const { username } = req.body;
    // CRITICAL FIX: This sets the session for the new device immediately.
    req.session.username = username; 
    req.session.isTemporary = true; 
    req.session.save();

    // Auto-approve and signal success to the frontend
    res.json({ approved: true });
});

// --- Profile (Used by Home Page) ---
app.get('/profile', (req, res) => {
    const username = req.session.username || req.query.username; 
    
    if (!username) return res.status(401).json({ message: 'Not authenticated' });

    const user = findUserByUsername(username);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const currentDevice = user.devices.length ? user.devices[0] : null; 
    
    res.json({
        username: user.username,
        devices: user.devices.map(dev => ({
            deviceName: dev.name,
            credentialID: dev.id,
            registered: dev.registered || false,
            lastSeen: dev.lastSeen || new Date().toISOString()
        })),
        currentDevice: currentDevice
            ? {
                id: currentDevice.id,
                deviceName: currentDevice.name,
                registered: currentDevice.registered || false
              }
            : null,
        isTemporaryDevice: req.session.isTemporary || false
    });
});

// --- Logout ---
app.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

// --- Server Startup ---
app.use((req, res) => {
  res.status(404).json({ message: 'Not found' });
});

app.listen(PORT, async () => {
  await loadUsers();
  console.log(`✅ Server running at http://localhost:${PORT}`);
});