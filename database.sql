CREATE DATABASE IF NOT EXISTS endless_abyss_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE endless_abyss_db;

CREATE TABLE IF NOT EXISTS depth_notes (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    author VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    depth_meters DECIMAL(10, 2) UNSIGNED NOT NULL,
    beacon_color CHAR(7) NOT NULL DEFAULT '#94d8d0',
    echoes INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_depth_notes_depth_created (depth_meters, created_at)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS leaderboard (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    explorer_name VARCHAR(100) NOT NULL,
    max_depth_meters DECIMAL(10, 2) UNSIGNED NOT NULL,
    rank_title VARCHAR(40) NOT NULL DEFAULT 'Orbital Drifter',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_leaderboard_explorer_name (explorer_name),
    KEY idx_leaderboard_max_depth (max_depth_meters, updated_at)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

DROP PROCEDURE IF EXISTS endless_abyss_add_column_if_missing;
DELIMITER $$
CREATE PROCEDURE endless_abyss_add_column_if_missing(
    IN p_table_name VARCHAR(64),
    IN p_column_name VARCHAR(64),
    IN p_column_definition VARCHAR(255)
)
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = p_table_name
          AND COLUMN_NAME = p_column_name
    ) THEN
        SET @endless_abyss_ddl = CONCAT(
            'ALTER TABLE `', p_table_name, '` ADD COLUMN `',
            p_column_name, '` ', p_column_definition
        );
        PREPARE endless_abyss_statement FROM @endless_abyss_ddl;
        EXECUTE endless_abyss_statement;
        DEALLOCATE PREPARE endless_abyss_statement;
    END IF;
END$$
DELIMITER ;

CALL endless_abyss_add_column_if_missing(
    'depth_notes',
    'beacon_color',
    'CHAR(7) NOT NULL DEFAULT ''#94d8d0'' AFTER depth_meters'
);
CALL endless_abyss_add_column_if_missing(
    'depth_notes',
    'echoes',
    'INT UNSIGNED NOT NULL DEFAULT 0 AFTER beacon_color'
);
CALL endless_abyss_add_column_if_missing(
    'leaderboard',
    'rank_title',
    'VARCHAR(40) NOT NULL DEFAULT ''Orbital Drifter'' AFTER max_depth_meters'
);

DROP PROCEDURE endless_abyss_add_column_if_missing;

UPDATE leaderboard
SET rank_title = CASE
    WHEN max_depth_meters >= 15000 THEN 'Void Walker'
    WHEN max_depth_meters >= 6000 THEN 'Core Breaker'
    WHEN max_depth_meters >= 3000 THEN 'Trench Diver'
    ELSE 'Orbital Drifter'
END;

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'The sky has no ceiling here. Keep your eyes on the slow blue curve below.', 40.00, '#b8d9ff'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'The sky has no ceiling here. Keep your eyes on the slow blue curve below.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'Aurora ribbons drift past the hull. The silence feels almost luminous.', 180.00, '#d6a8ff'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'Aurora ribbons drift past the hull. The silence feels almost luminous.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'The high clouds are lit from underneath; every shadow looks like a continent.', 520.00, '#f4d28a'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'The high clouds are lit from underneath; every shadow looks like a continent.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'Rain drums softly against the glass. The surface is already a distant memory.', 1100.00, '#9de3d5'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'Rain drums softly against the glass. The surface is already a distant memory.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'The sunlight breaks into wavering columns. A school of silver fish just passed.', 2200.00, '#6dd9ef'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'The sunlight breaks into wavering columns. A school of silver fish just passed.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'A cold blue glow pulses in the dark. Something down here is answering the beacon.', 4200.00, '#8aabff'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'A cold blue glow pulses in the dark. Something down here is answering the beacon.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'The stone glows from within. The drill is holding steady; keep descending.', 7200.00, '#ff9a68'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'The stone glows from within. The drill is holding steady; keep descending.'
);

INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
SELECT 'Abyss Archive', 'No map reaches this far. Leave a light for whoever finds the next horizon.', 12000.00, '#d5a5ff'
WHERE NOT EXISTS (
    SELECT 1 FROM depth_notes
    WHERE author = 'Abyss Archive' AND message = 'No map reaches this far. Leave a light for whoever finds the next horizon.'
);
