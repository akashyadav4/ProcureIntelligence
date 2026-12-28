INSERT OVERWRITE {gold}.project_profile
WITH main_sector AS (
  SELECT ps.project_id, s.name,
         row_number() OVER (PARTITION BY ps.project_id ORDER BY ps.share_percent DESC, s.sector_code) AS place
  FROM {silver}.project_sector ps JOIN {silver}.sector s ON s.sector_code = ps.sector_code
),
facts AS (
  SELECT p.project_id, p.name, p.country_code, c.name AS country_name, c.region, m.name AS sector,
         p.lending_instrument, CAST(p.commitment_usd AS DOUBLE) AS commitment_usd, p.approval_date, p.closing_date,
         p.status, p.implementing_agency,
         p._source, p._source_ref, p._ingested_at, p._as_of, p._public_from, p._public_from_estimated,
         p._classification, p._load_id
  FROM {silver}.project p
  LEFT JOIN {silver}.country c ON c.country_code = p.country_code
  LEFT JOIN main_sector m ON m.project_id = p.project_id AND m.place = 1
)
SELECT project_id, name, country_code, country_name, region, sector, lending_instrument, commitment_usd,
       approval_date, closing_date, status, implementing_agency,
       _source, _source_ref, _ingested_at, _as_of, _public_from, _public_from_estimated, _classification,
       sha2(to_json(struct(project_id, name, country_code, country_name, region, sector, lending_instrument,
                           commitment_usd, approval_date, closing_date, status, implementing_agency)), 256),
       _load_id
FROM facts
