const express = require('express');
const { Pool } = require('pg');
const multer = require('multer');
const path = require('path');
const session = require('express-session');

const app = express();
const port = process.env.PORT || 3000;

// ============================================================
// CONNEXION À LA BASE DE DONNÉES (Supabase) - IPv4 FORCÉ
// ============================================================
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    family: 4 // Force l'utilisation de l'IPv4 (indispensable sur Render)
});

// Petit log pour vérifier la chaîne utilisée (visible dans les logs Render)
console.log('🔗 DATABASE_URL utilisée :', process.env.DATABASE_URL);

// ============================================================
// CONFIGURATION UPLOAD (photos)
// ============================================================
const storage = multer.diskStorage({
    destination: './uploads/',
    filename: (req, file, cb) => {
        cb(null, Date.now() + path.extname(file.originalname));
    }
});
const upload = multer({ storage });

// ============================================================
// MIDDLEWARE
// ============================================================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));
app.use(express.static('public'));

// ============================================================
// SESSIONS
// ============================================================
app.use(session({
    secret: process.env.SESSION_SECRET || 'un_secret_tres_long_et_complexe_123456',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

// ============================================================
// ROUTES
// ============================================================

// --- Page d'accueil ---
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// --- Page de connexion ---
app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// --- Page Clients (interface) ---
app.get('/clients-view', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'clients.html'));
});

// --- Traitement du formulaire de connexion ---
app.post('/login', async (req, res) => {
    console.log('🔵 Route /login appelée');
    const { email, password } = req.body;
    console.log('📧 Email reçu :', email);
    console.log('🔑 Mot de passe reçu :', password);

    if (!email || !password) {
        console.log('❌ Email ou mot de passe manquant');
        return res.status(400).json({ error: 'Email et mot de passe requis' });
    }

    try {
        console.log('🟢 Tentative de connexion à la base...');
        const result = await pool.query('SELECT * FROM utilisateurs WHERE email = $1', [email]);
        console.log('📊 Résultat de la requête :', result.rows);

        const user = result.rows[0];
        if (!user) {
            console.log('❌ Utilisateur non trouvé');
            return res.status(401).json({ error: 'Identifiants incorrects' });
        }

        console.log('👤 Utilisateur trouvé :', user.email);
        console.log('🔐 Mot de passe stocké :', user.password_hash);

        if (password !== user.password_hash) {
            console.log('❌ Mot de passe incorrect');
            return res.status(401).json({ error: 'Identifiants incorrects' });
        }

        req.session.userId = user.id;
        req.session.userEmail = user.email;
        req.session.userNom = user.nom;
        console.log('✅ Connexion réussie pour :', user.email);

        res.json({ message: 'Connexion réussie', redirect: '/' });
    } catch (error) {
        console.error('❌ ERREUR SQL :', error);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// --- Déconnexion ---
app.post('/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Déconnecté' });
});

// --- Middleware de protection ---
function isAuthenticated(req, res, next) {
    if (req.session.userId) {
        next();
    } else {
        res.status(401).json({ error: 'Non authentifié' });
    }
}

// ============================================================
// ROUTES PROTÉGÉES (API)
// ============================================================

// --- Récupérer tous les clients ---
app.get('/clients', isAuthenticated, async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM clients ORDER BY id');
        res.json(result.rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- Récupérer un client par ID ---
app.get('/clients/:id', isAuthenticated, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
        const result = await pool.query('SELECT * FROM clients WHERE id = $1', [id]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Client non trouvé' });
        res.json(result.rows[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- Ajouter un client ---
app.post('/clients', isAuthenticated, async (req, res) => {
    const { nom, email, telephone } = req.body;
    try {
        const result = await pool.query(
            'INSERT INTO clients (nom, email, telephone, date_inscription) VALUES ($1, $2, $3, NOW()) RETURNING *',
            [nom, email, telephone]
        );
        res.json(result.rows[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- Modifier un client ---
app.put('/clients/:id', isAuthenticated, async (req, res) => {
    const id = parseInt(req.params.id);
    const { nom, email, telephone } = req.body;
    try {
        const result = await pool.query(
            'UPDATE clients SET nom = $1, email = $2, telephone = $3 WHERE id = $4 RETURNING *',
            [nom, email, telephone, id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'Client non trouvé' });
        res.json(result.rows[0]);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- Supprimer un client ---
app.delete('/clients/:id', isAuthenticated, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
        const result = await pool.query('DELETE FROM clients WHERE id = $1 RETURNING *', [id]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Client non trouvé' });
        res.json({ message: 'Client supprimé' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- Upload de photo ---
app.post('/upload/:id', isAuthenticated, upload.single('photo'), async (req, res) => {
    const id = parseInt(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'Aucune photo' });
    const photoUrl = `/uploads/${req.file.filename}`;
    try {
        await pool.query('UPDATE clients SET photo = $1 WHERE id = $2', [photoUrl, id]);
        res.json({ photoUrl });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============================================================
// DÉMARRAGE DU SERVEUR
// ============================================================
app.listen(port, () => {
    console.log(`🚀 Serveur sur http://localhost:${port}`);
    console.log(`📋 API Clients : http://localhost:${port}/clients`);
    console.log(`👥 Clients view : http://localhost:${port}/clients-view`);
});