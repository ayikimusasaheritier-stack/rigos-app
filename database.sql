CREATE DATABASE rigos_db;

\c rigos_db;

CREATE TABLE clients (
    id SERIAL PRIMARY KEY,
    nom VARCHAR(100),
    email VARCHAR(255),
    telephone VARCHAR(20),
    date_inscription DATE
);

INSERT INTO clients (nom, email, telephone, date_inscription) 
VALUES 
    ('Société Alpha', 'contact@alpha.fr', '0123456789', '2025-01-15'),
    ('Entreprise Beta', 'info@beta.com', '0987654321', '2025-02-20');