const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { pool, ensureCompatibleSchema } = require('../config/db');
const {
    validateAndNormalizeCsv,
    loadMappingFile,
    importValidatedDataset,
} = require('../services/csvIngestion');

function parseArgs(argv) {
    const args = { dryRun: false };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--file' && argv[i + 1]) args.file = argv[++i];
        else if (arg === '--mapping' && argv[i + 1]) args.mapping = argv[++i];
        else if (arg === '--source' && argv[i + 1]) args.source = argv[++i];
        else if (arg === '--version' && argv[i + 1]) args.version = argv[++i];
        else if (arg === '--dry-run') args.dryRun = true;
    }
    return args;
}

async function run() {
    const args = parseArgs(process.argv.slice(2));
    const configuredFile = args.file || process.env.KAGGLE_DATASET_FILE;
    if (!configuredFile) {
        console.error(
            'No CSV file specified. Pass --file <path> or set KAGGLE_DATASET_FILE in .env (under data/external/kaggle/).'
        );
        process.exit(1);
    }

    const candidatePath = path.isAbsolute(configuredFile)
        ? configuredFile
        : path.resolve(__dirname, '../../data/external/kaggle', configuredFile);

    if (!fs.existsSync(candidatePath)) {
        console.error(`CSV file not found at: ${candidatePath}`);
        process.exit(1);
    }

    const mappingPath = args.mapping || process.env.KAGGLE_MAPPING_FILE || null;
    const mapping = mappingPath ? loadMappingFile(mappingPath) : {};

    const csvText = fs.readFileSync(candidatePath, 'utf8');
    const report = validateAndNormalizeCsv(csvText, {
        mapping,
        dataSource: args.source || mapping.dataSource || process.env.DATA_SOURCE || 'kaggle_import',
        datasetVersion: args.version || mapping.datasetVersion || process.env.DATASET_VERSION || 'v1-kaggle',
        sourceFile: path.basename(candidatePath),
        kaggleUrl: process.env.KAGGLE_DATASET_URL || mapping.datasetUrlPlaceholder || null,
    });

    console.log('=== CSV Ingestion Validation Report ===');
    console.log(JSON.stringify({
        valid: report.valid,
        error: report.error,
        summary: report.summary,
        columnTypes: report.columnTypes,
        missingFields: report.missingFields,
        derivableFields: report.derivableFields,
        warnings: report.warnings,
        invalidRecordsSample: report.invalidRecords.slice(0, 10),
        duplicateRecordsCount: report.duplicateRecords.length,
    }, null, 2));

    if (!report.valid) {
        process.exit(1);
    }

    if (args.dryRun) {
        console.log('Dry-run mode enabled; PostgreSQL was not modified.');
        return;
    }

    try {
        await ensureCompatibleSchema(pool);
        const result = await importValidatedDataset(pool, report);
        console.log('PostgreSQL import completed:', result);
    } finally {
        await pool.end();
    }
}

if (require.main === module) {
    run().catch((err) => {
        console.error('Ingestion failed:', err);
        process.exit(1);
    });
}
