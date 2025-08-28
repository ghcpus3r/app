const fs = require('fs');
const path = require('path');

const dossierProjet = '.';
const fichierSortie = 'fichiers_copies.txt';

const exclusions = [
  'node_modules',
  'data',
  'chunks.csv',
  '.env',
  'cmd_copie.cjs',
  '.git',
  '.bolt',
  'dist',
  'build',
  '__pycache__',
  fichierSortie,
  '.DS_Store'
];

function estExclu(cheminRelatif) {
  return exclusions.some(exclu => cheminRelatif === exclu || cheminRelatif.startsWith(exclu + path.sep));
}

function parcourirEtCopier(dossier, sortieStream) {
  const fichiers = fs.readdirSync(dossier);

  fichiers.forEach(nom => {
    const cheminComplet = path.join(dossier, nom);
    const cheminRelatif = path.relative(dossierProjet, cheminComplet);
    const stat = fs.statSync(cheminComplet);

    if (estExclu(cheminRelatif)) {
      sortieStream.write(`\n##### ${cheminRelatif} (exclu de la copie) #####\n`);
      return;
    }

    if (stat.isDirectory()) {
      parcourirEtCopier(cheminComplet, sortieStream);
    } else if (stat.isFile()) {
      try {
        const contenu = fs.readFileSync(cheminComplet, 'utf-8');
        sortieStream.write(`\n##### ${cheminRelatif} #####\n`);
        sortieStream.write(`${contenu}\n`);
      } catch (err) {
        sortieStream.write(`\n##### ${cheminRelatif} (lecture impossible) #####\n`);
        console.warn(`⚠️ Erreur lecture ${cheminRelatif} : ${err.message}`);
      }
    }
  });
}

function lancerCopie() {
  const sortieStream = fs.createWriteStream(fichierSortie, { flags: 'w' });
  console.log('📦 Copie des fichiers en cours...');

  parcourirEtCopier(dossierProjet, sortieStream);

  sortieStream.end(() => {
    console.log(`✅ Fichier généré : ${fichierSortie}`);
  });
}

lancerCopie();
