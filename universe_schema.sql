CREATE DATABASE IF NOT EXISTS endless_abyss_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE endless_abyss_db;

CREATE TABLE IF NOT EXISTS galaxies (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(128) NOT NULL,
    `type` ENUM('Spiral', 'Elliptical', 'Irregular') NOT NULL,
    distance_mly DECIMAL(12, 4) UNSIGNED NOT NULL,
    diameter_kly DECIMAL(12, 3) UNSIGNED NOT NULL,
    star_count_billions DECIMAL(14, 2) UNSIGNED NOT NULL,
    color_hex CHAR(7) NOT NULL,
    coord_x DECIMAL(14, 6) NOT NULL,
    coord_y DECIMAL(14, 6) NOT NULL,
    coord_z DECIMAL(14, 6) NOT NULL,
    description TEXT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_galaxies_name (name),
    KEY idx_galaxies_distance (distance_mly)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS star_systems (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    galaxy_id INT UNSIGNED NOT NULL,
    name VARCHAR(128) NOT NULL,
    spectral_class ENUM('O', 'B', 'A', 'F', 'G', 'K', 'M') NOT NULL,
    distance_ly DECIMAL(16, 3) UNSIGNED NOT NULL,
    temp_kelvin DECIMAL(8, 2) UNSIGNED NOT NULL,
    x DECIMAL(14, 3) NOT NULL,
    y DECIMAL(14, 3) NOT NULL,
    z DECIMAL(14, 3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_star_systems_galaxy_name (galaxy_id, name),
    KEY idx_star_systems_distance (distance_ly),
    CONSTRAINT fk_star_systems_galaxy
        FOREIGN KEY (galaxy_id) REFERENCES galaxies (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planets (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    system_id INT UNSIGNED NOT NULL,
    name VARCHAR(128) NOT NULL,
    planet_type ENUM('Terrestrial', 'Gas Giant', 'Ice Giant', 'Super-Earth', 'Lava World') NOT NULL,
    radius_earth DECIMAL(9, 4) UNSIGNED NOT NULL,
    mass_earth DECIMAL(12, 5) UNSIGNED NULL,
    orbital_period_days DECIMAL(16, 7) UNSIGNED NOT NULL,
    distance_au DECIMAL(14, 9) UNSIGNED NOT NULL,
    temp_kelvin DECIMAL(8, 2) UNSIGNED NULL,
    atmosphere_json JSON NULL,
    habitability_score DECIMAL(5, 2) UNSIGNED NOT NULL DEFAULT 0,
    has_rings TINYINT(1) NOT NULL DEFAULT 0,
    texture_seed INT UNSIGNED NOT NULL,
    lore TEXT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_planets_system_name (system_id, name),
    KEY idx_planets_system_orbit (system_id, distance_au),
    CONSTRAINT fk_planets_system
        FOREIGN KEY (system_id) REFERENCES star_systems (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS observatory_logs (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    planet_id INT UNSIGNED NOT NULL,
    astronomer_name VARCHAR(100) NOT NULL,
    observation_note TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_observatory_logs_planet_created (planet_id, created_at),
    CONSTRAINT fk_observatory_logs_planet
        FOREIGN KEY (planet_id) REFERENCES planets (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planned_missions (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    mission_name VARCHAR(160) NOT NULL,
    origin_name VARCHAR(128) NOT NULL,
    destination_name VARCHAR(128) NOT NULL,
    distance_ly DECIMAL(24, 12) UNSIGNED NOT NULL,
    propulsion_mode VARCHAR(32) NOT NULL,
    travel_time_display VARCHAR(512) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_planned_missions_created (created_at)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Galaxy map coordinates are projected from the Milky Way origin, in millions of light-years.
INSERT INTO galaxies
    (name, `type`, distance_mly, diameter_kly, star_count_billions, color_hex, coord_x, coord_y, coord_z, description)
VALUES
    ('Milky Way', 'Spiral', 0.0000, 100.000, 200.00, '#9fb4d8', 0.000000, 0.000000, 0.000000,
     'Our barred spiral home, containing the Sun and the Solar System.'),
    ('Andromeda', 'Spiral', 2.5370, 220.000, 1000.00, '#b8a0d4', 2.530000, 0.100000, 0.200000,
     'The nearest large spiral galaxy and the Milky Way’s future major merger companion.'),
    ('Sombrero Galaxy', 'Spiral', 31.1000, 50.000, 120.00, '#e3c69a', 9.550000, 29.400000, 0.700000,
     'A bright, edge-on spiral recognized by its luminous central bulge and broad dust lane.'),
    ('Whirlpool Galaxy', 'Spiral', 23.0000, 76.000, 100.00, '#76a9d6', 19.200000, 12.500000, 0.300000,
     'A face-on grand-design spiral whose sweeping arms interact with a smaller companion.'),
    ('Triangulum Galaxy', 'Spiral', 2.7300, 60.000, 40.00, '#a2c5e8', 2.730000, 0.050000, 0.020000,
     'A nearby, loosely wound spiral in the Local Group, also catalogued as Messier 33.'),
    ('Messier 87', 'Elliptical', 53.5000, 240.000, 1000.00, '#d2a4d7', 53.500000, 0.550000, 0.280000,
     'A giant elliptical galaxy in Virgo, famous for its relativistic jet and central black hole.')
ON DUPLICATE KEY UPDATE
    `type` = VALUES(`type`),
    distance_mly = VALUES(distance_mly),
    diameter_kly = VALUES(diameter_kly),
    star_count_billions = VALUES(star_count_billions),
    color_hex = VALUES(color_hex),
    coord_x = VALUES(coord_x),
    coord_y = VALUES(coord_y),
    coord_z = VALUES(coord_z),
    description = VALUES(description);

SET @milky_way_id = (SELECT id FROM galaxies WHERE name = 'Milky Way');
SET @andromeda_id = (SELECT id FROM galaxies WHERE name = 'Andromeda');
SET @sombrero_id = (SELECT id FROM galaxies WHERE name = 'Sombrero Galaxy');
SET @whirlpool_id = (SELECT id FROM galaxies WHERE name = 'Whirlpool Galaxy');
SET @triangulum_id = (SELECT id FROM galaxies WHERE name = 'Triangulum Galaxy');
SET @messier_87_id = (SELECT id FROM galaxies WHERE name = 'Messier 87');

-- System positions x/y/z are local Cartesian light-years; distance_ly is from Earth.
INSERT INTO star_systems
    (galaxy_id, name, spectral_class, distance_ly, temp_kelvin, x, y, z)
VALUES
    (@milky_way_id, 'Solar System', 'G', 0.000, 5772.00, 0.000, 0.000, 0.000),
    (@milky_way_id, 'Proxima Cen', 'M', 4.246, 3042.00, 4.200, 0.100, 0.500),
    (@milky_way_id, 'TRAPPIST-1', 'M', 39.140, 2566.00, -35.000, 17.000, 3.000),
    (@milky_way_id, 'Kepler-186', 'M', 582.000, 3788.00, 520.000, -220.000, 140.000)
ON DUPLICATE KEY UPDATE
    spectral_class = VALUES(spectral_class),
    distance_ly = VALUES(distance_ly),
    temp_kelvin = VALUES(temp_kelvin),
    x = VALUES(x),
    y = VALUES(y),
    z = VALUES(z);

SET @solar_system_id = (SELECT id FROM star_systems WHERE galaxy_id = @milky_way_id AND name = 'Solar System');
SET @proxima_system_id = (SELECT id FROM star_systems WHERE galaxy_id = @milky_way_id AND name = 'Proxima Cen');
SET @trappist_system_id = (SELECT id FROM star_systems WHERE galaxy_id = @milky_way_id AND name = 'TRAPPIST-1');
SET @kepler_186_system_id = (SELECT id FROM star_systems WHERE galaxy_id = @milky_way_id AND name = 'Kepler-186');

-- Equilibrium temperatures and measured orbital parameters for the three exoplanet systems
-- are curated from the NASA Exoplanet Archive pscomppars table (accessed 2026-11-25).
-- Habitability scores are illustrative project values, not NASA Archive measurements.
INSERT INTO planets
    (system_id, name, planet_type, radius_earth, mass_earth, orbital_period_days, distance_au, temp_kelvin,
     atmosphere_json, habitability_score, has_rings, texture_seed, lore)
VALUES
    (@solar_system_id, 'Mercury', 'Terrestrial', 0.3830, 0.05530, 87.9690000, 0.387098000, 440.00,
     '{"status":"trace exosphere","composition":["oxygen","sodium","hydrogen","helium","potassium"]}', 0.00, 0, 1001,
     'A cratered iron-rich world racing around the Sun in less than three Earth months.'),
    (@solar_system_id, 'Venus', 'Terrestrial', 0.9499, 0.81500, 224.7010000, 0.723332000, 737.00,
     '{"status":"measured","composition":{"carbon_dioxide":0.965,"nitrogen":0.035},"surface_pressure_atm":92}', 2.00, 0, 1002,
     'A volcanic planet wrapped in dense clouds and an atmosphere rich in carbon dioxide.'),
    (@solar_system_id, 'Earth', 'Terrestrial', 1.0000, 1.00000, 365.2563630, 1.000000000, 288.00,
     '{"status":"measured","composition":{"nitrogen":0.7808,"oxygen":0.2095,"argon":0.0093,"carbon_dioxide":0.0004}}', 100.00, 0, 1003,
     'The known ocean world whose surface supports a remarkable diversity of life.'),
    (@solar_system_id, 'Mars', 'Terrestrial', 0.5320, 0.10700, 686.9800000, 1.523679000, 210.00,
     '{"status":"measured","composition":{"carbon_dioxide":0.953,"nitrogen":0.027,"argon":0.016}}', 25.00, 0, 1004,
     'A cold desert world marked by ancient river valleys, giant volcanoes, and polar ice.'),
    (@solar_system_id, 'Jupiter', 'Gas Giant', 11.2090, 317.83000, 4332.5890000, 5.204400000, 165.00,
     '{"status":"measured","composition":{"hydrogen":0.90,"helium":0.10}}', 0.00, 1, 1005,
     'A vast gas giant with turbulent cloud bands, powerful storms, and a retinue of moons.'),
    (@solar_system_id, 'Saturn', 'Gas Giant', 9.4490, 95.16000, 10759.2200000, 9.582600000, 134.00,
     '{"status":"measured","composition":{"hydrogen":0.96,"helium":0.03}}', 0.00, 1, 1006,
     'A low-density gas giant surrounded by a spectacular system of icy rings.'),
    (@solar_system_id, 'Uranus', 'Ice Giant', 4.0070, 14.54000, 30688.5000000, 19.218400000, 76.00,
     '{"status":"measured","composition":{"hydrogen":0.83,"helium":0.15,"methane":0.02}}', 0.00, 1, 1007,
     'An ice giant that rotates on its side beneath a blue-green methane haze.'),
    (@solar_system_id, 'Neptune', 'Ice Giant', 3.8830, 17.15000, 60182.0000000, 30.110000000, 72.00,
     '{"status":"measured","composition":{"hydrogen":0.80,"helium":0.19,"methane":0.01}}', 0.00, 1, 1008,
     'A distant ice giant with supersonic winds and a deep blue atmosphere.'),

    (@proxima_system_id, 'Proxima Cen b', 'Terrestrial', 1.0200, 1.05500, 11.1846500, 0.048480000, 218.00,
     '{"status":"unknown","note":"No confirmed atmospheric composition in the seed catalog."}', 48.00, 0, 2001,
     'A temperate-zone planet orbiting the nearest known stellar neighbor to the Sun.'),
    (@proxima_system_id, 'Proxima Cen d', 'Terrestrial', 0.6920, 0.26000, 5.1233800, 0.028810000, 282.00,
     '{"status":"unknown","note":"No confirmed atmospheric composition in the seed catalog."}', 30.00, 0, 2002,
     'A small, close-orbiting planet detected in radial-velocity observations of Proxima Centauri.'),

    (@trappist_system_id, 'TRAPPIST-1 b', 'Terrestrial', 1.1160, 1.37400, 1.5108260, 0.011540000, 397.60,
     '{"status":"unknown"}', 6.00, 0, 3001, 'The innermost of seven known Earth-sized worlds orbiting an ultracool dwarf.'),
    (@trappist_system_id, 'TRAPPIST-1 c', 'Terrestrial', 1.0970, 1.30800, 2.4219370, 0.015800000, 339.70,
     '{"status":"unknown"}', 12.00, 0, 3002, 'A rocky world receiving more stellar energy than Earth.'),
    (@trappist_system_id, 'TRAPPIST-1 d', 'Terrestrial', 0.7880, 0.38800, 4.0492190, 0.022270000, 286.20,
     '{"status":"unknown"}', 52.00, 0, 3003, 'A compact inner planet with a measured mass and radius close to Earth’s.'),
    (@trappist_system_id, 'TRAPPIST-1 e', 'Terrestrial', 0.9200, 0.69200, 6.1010130, 0.029250000, 249.70,
     '{"status":"unknown"}', 72.00, 0, 3004, 'A rocky planet in the system’s temperate orbital region.'),
    (@trappist_system_id, 'TRAPPIST-1 f', 'Terrestrial', 1.0450, 1.03900, 9.2075400, 0.038490000, 217.70,
     '{"status":"unknown"}', 62.00, 0, 3005, 'A cool, Earth-sized world farther along the tightly packed planetary chain.'),
    (@trappist_system_id, 'TRAPPIST-1 g', 'Terrestrial', 1.1290, 1.32100, 12.3524460, 0.046830000, 197.30,
     '{"status":"unknown"}', 52.00, 0, 3006, 'The second-largest known planet in a resonant chain of seven.'),
    (@trappist_system_id, 'TRAPPIST-1 h', 'Terrestrial', 0.7550, 0.32600, 18.7728660, 0.061890000, 171.70,
     '{"status":"unknown"}', 25.00, 0, 3007, 'A small outer planet completing the remarkable TRAPPIST-1 system.'),

    (@kepler_186_system_id, 'Kepler-186 b', 'Terrestrial', 1.0700, 1.24000, 3.8867907, 0.034300000, 571.00,
     '{"status":"unknown"}', 3.00, 0, 4001, 'The closest-in known planet of a cool red dwarf star.'),
    (@kepler_186_system_id, 'Kepler-186 c', 'Super-Earth', 1.2500, 2.10000, 7.2673020, 0.045100000, 464.00,
     '{"status":"unknown"}', 10.00, 0, 4002, 'A compact planet discovered by the Kepler transit survey.'),
    (@kepler_186_system_id, 'Kepler-186 d', 'Super-Earth', 1.4000, 2.54000, 13.3429960, 0.078100000, 379.00,
     '{"status":"unknown"}', 20.00, 0, 4003, 'A warm super-Earth orbiting a star smaller and cooler than the Sun.'),
    (@kepler_186_system_id, 'Kepler-186 e', 'Super-Earth', 1.2700, 2.15000, 22.4077040, 0.110000000, 319.00,
     '{"status":"unknown"}', 35.00, 0, 4004, 'One of five known planets in the Kepler-186 system.'),
    (@kepler_186_system_id, 'Kepler-186 f', 'Terrestrial', 1.1700, 1.71000, 129.9441000, 0.432000000, 177.00,
     '{"status":"unknown"}', 60.00, 0, 4005, 'An Earth-sized planet orbiting within the outer part of its star’s habitable zone.')
ON DUPLICATE KEY UPDATE
    planet_type = VALUES(planet_type),
    radius_earth = VALUES(radius_earth),
    mass_earth = VALUES(mass_earth),
    orbital_period_days = VALUES(orbital_period_days),
    distance_au = VALUES(distance_au),
    temp_kelvin = VALUES(temp_kelvin),
    atmosphere_json = VALUES(atmosphere_json),
    habitability_score = VALUES(habitability_score),
    has_rings = VALUES(has_rings),
    texture_seed = VALUES(texture_seed),
    lore = VALUES(lore);
