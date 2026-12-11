'use strict';

const { apply } = require('./exclusion-builder');

/** Generated from legacy OracleSql.cs. Do not edit by hand. */
const sql = {};

sql.ProviderPredicate = `a.providercode = :p_provider`;
sql.ExcludedProductCode = `ICENP_MASTER`;
sql.ProductDisplayExpr = `NVL(p.description, acs.productcode)`;
sql.ReasonDisplayExpr = `NVL(lt.translated_string, NVL(sr.description, TO_CHAR(ast.reason)))`;
sql.ReasonChartLabelExpr = `NVL(lt.translated_string, NVL(sr.description, NVL(TO_CHAR(ast.reason), 'Unknown')))`;
sql.ReasonLookupJoins = `
LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'`;
sql.NewActiveBaseFrom = apply(`
FROM accounts a
WHERE a.providercode = :p_provider
  AND a.registrationdate >= :p_from
  AND a.registrationdate < :p_to_exclusive
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1
            FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1
            FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1
            FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.servicetype = :p_service_type
        )
      )
  AND (
        :p_search IS NULL
        OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR EXISTS (
            SELECT 1
            FROM accountservices acs
            LEFT JOIN products p ON p.code = acs.productcode
            WHERE acs.accountid = a.id
              AND (
                    UPPER(acs.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(acs.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(p.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                  )
        )
      )`);
sql.CountNewActiveLines = `
SELECT COUNT(DISTINCT a.id) AS CNT
` + sql.NewActiveBaseFrom;
sql.SelectNewActiveLines = apply(`
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      service_id, registration_date, account_code, account_name, product, service_code,
      service_type, quantity, customer, region, email
    FROM (
      SELECT
        NVL(acs.id, 0) AS service_id,
        a.registrationdate AS registration_date,
        a.code AS account_code,
        a.accountname AS account_name,
        NVL(p.description, acs.productcode) AS product,
        acs.servicecode AS service_code,
        acs.servicetype AS service_type,
        aq.quantity AS quantity,
        TRIM(NVL(c.firstname,'') || ' ' || NVL(c.middlename,'') || ' ' || NVL(c.lastname,'')) AS customer,
        c.state AS region,
        c.email AS email,
        ROW_NUMBER() OVER (
          PARTITION BY a.id
          ORDER BY acs.id NULLS LAST, aq.fromdate DESC NULLS LAST, c.email NULLS LAST) AS rn
      FROM accounts a
      LEFT JOIN accountservices acs ON acs.accountid = a.id
      LEFT JOIN products p ON p.code = acs.productcode
      LEFT JOIN asquantity aq ON aq.asid = acs.id
      LEFT JOIN acctcontacts c ON c.accountid = a.id
      WHERE a.providercode = :p_provider
        AND a.registrationdate >= :p_from
        AND a.registrationdate < :p_to_exclusive
        AND (
              :p_region IS NULL
              OR EXISTS (
                  SELECT 1 FROM acctcontacts cx
                  WHERE cx.accountid = a.id
                    AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
              )
            )
        AND (
              :p_product IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.productcode = :p_product
              )
            )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
        AND (
              :p_service_type IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.servicetype = :p_service_type
              )
            )
        AND (
              :p_search IS NULL
              OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  LEFT JOIN products px ON px.code = sx.productcode
                  WHERE sx.accountid = a.id
                    AND (
                          UPPER(sx.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(sx.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(px.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        )
              )
            )
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY registration_date DESC, account_code
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`);
sql.CurrentActiveBaseFrom = apply(`
FROM accounts a
WHERE a.providercode = :p_provider
  AND a.activationdate IS NOT NULL
  AND a.ownstatus = :p_active_status
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.servicetype = :p_service_type
        )
      )
  AND (
        :p_search IS NULL
        OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            LEFT JOIN products p ON p.code = acs.productcode
            WHERE acs.accountid = a.id
              AND (
                    UPPER(acs.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(acs.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(p.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                  )
        )
      )`);
sql.CountCurrentActiveLines = `
SELECT COUNT(DISTINCT a.id) AS CNT
` + sql.CurrentActiveBaseFrom;
sql.SelectCurrentActiveLines = apply(`
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      account_id, account_code, account_name, status_code,
      customer, region, email, activation_date, product, service_code, service_type
    FROM (
      SELECT
        a.id AS account_id,
        a.code AS account_code,
        a.accountname AS account_name,
        a.ownstatus AS status_code,
        TRIM(NVL(c.firstname,'') || ' ' || NVL(c.middlename,'') || ' ' || NVL(c.lastname,'')) AS customer,
        c.state AS region,
        c.email AS email,
        a.activationdate AS activation_date,
        NVL(p.description, acs.productcode) AS product,
        acs.servicecode AS service_code,
        acs.servicetype AS service_type,
        ROW_NUMBER() OVER (
          PARTITION BY a.id
          ORDER BY acs.id NULLS LAST, c.email NULLS LAST) AS rn
      FROM accounts a
      LEFT JOIN accountservices acs ON acs.accountid = a.id
      LEFT JOIN products p ON p.code = acs.productcode
      LEFT JOIN acctcontacts c ON c.accountid = a.id
      WHERE a.providercode = :p_provider
        AND a.activationdate IS NOT NULL
        AND a.ownstatus = :p_active_status
        AND (
              :p_region IS NULL
              OR EXISTS (
                  SELECT 1 FROM acctcontacts cx
                  WHERE cx.accountid = a.id
                    AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
              )
            )
        AND (
              :p_product IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.productcode = :p_product
              )
            )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
        AND (
              :p_service_type IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.servicetype = :p_service_type
              )
            )
        AND (
              :p_search IS NULL
              OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  LEFT JOIN products px ON px.code = sx.productcode
                  WHERE sx.accountid = a.id
                    AND (
                          UPPER(sx.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(sx.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(px.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        )
              )
            )
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY account_name, account_id
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`);
sql.ActivatedDuringPeriodBaseFrom = apply(`
FROM accounts a
WHERE a.providercode = :p_provider
  AND a.activationdate IS NOT NULL
  AND a.activationdate >= :p_from
  AND a.activationdate < :p_to_exclusive
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.servicetype = :p_service_type
        )
      )
  AND (
        :p_search IS NULL
        OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            LEFT JOIN products p ON p.code = acs.productcode
            WHERE acs.accountid = a.id
              AND (
                    UPPER(acs.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(acs.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(p.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                  )
        )
      )`);
sql.CountActivatedDuringPeriod = `
SELECT COUNT(DISTINCT a.id) AS CNT
` + sql.ActivatedDuringPeriodBaseFrom;
sql.SelectActivatedDuringPeriod = apply(`
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      account_id, account_code, account_name, status_code,
      customer, region, email, activation_date, product, service_code, service_type
    FROM (
      SELECT
        a.id AS account_id,
        a.code AS account_code,
        a.accountname AS account_name,
        a.ownstatus AS status_code,
        TRIM(NVL(c.firstname,'') || ' ' || NVL(c.middlename,'') || ' ' || NVL(c.lastname,'')) AS customer,
        c.state AS region,
        c.email AS email,
        a.activationdate AS activation_date,
        NVL(p.description, acs.productcode) AS product,
        acs.servicecode AS service_code,
        acs.servicetype AS service_type,
        ROW_NUMBER() OVER (
          PARTITION BY a.id
          ORDER BY acs.id NULLS LAST, c.email NULLS LAST) AS rn
      FROM accounts a
      LEFT JOIN accountservices acs ON acs.accountid = a.id
      LEFT JOIN products p ON p.code = acs.productcode
      LEFT JOIN acctcontacts c ON c.accountid = a.id
      WHERE a.providercode = :p_provider
        AND a.activationdate IS NOT NULL
        AND a.activationdate >= :p_from
        AND a.activationdate < :p_to_exclusive
        AND (
              :p_region IS NULL
              OR EXISTS (
                  SELECT 1 FROM acctcontacts cx
                  WHERE cx.accountid = a.id
                    AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
              )
            )
        AND (
              :p_product IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.productcode = :p_product
              )
            )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
        AND (
              :p_service_type IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.servicetype = :p_service_type
              )
            )
        AND (
              :p_search IS NULL
              OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  LEFT JOIN products px ON px.code = sx.productcode
                  WHERE sx.accountid = a.id
                    AND (
                          UPPER(sx.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(sx.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(px.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        )
              )
            )
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY activation_date DESC, account_name
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`);
sql.CountOpeningActiveLines = apply(`
SELECT COUNT(DISTINCT a.id) AS CNT
FROM accounts a
INNER JOIN acctstatus ast ON ast.accountid = a.id
WHERE a.providercode = :p_provider
  AND a.activationdate IS NOT NULL
  AND ast.status = :p_active_status
  AND ast.fromdate <= :p_from
  AND (ast.todate IS NULL OR ast.todate >= :p_from)
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts cx
            WHERE cx.accountid = a.id AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.servicetype = :p_service_type
        )
      )`);
sql.SuspendedAccountsBaseFrom = apply(`
FROM accounts a
WHERE a.providercode = :p_provider
  AND EXISTS (
        SELECT 1
        FROM acctstatus ast
        WHERE ast.accountid = a.id
          AND ast.status = :p_status
          AND ast.fromdate >= :p_from
          AND ast.fromdate < :p_to_exclusive
      )
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id
              AND acs.servicetype = :p_service_type
        )
      )
  AND (
        :p_search IS NULL
        OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            LEFT JOIN products p ON p.code = acs.productcode
            WHERE acs.accountid = a.id
              AND (
                    UPPER(acs.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(acs.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                    OR UPPER(p.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                  )
        )
      )`);
sql.CountSuspendedAccounts = `
SELECT COUNT(DISTINCT a.id) AS CNT
` + sql.SuspendedAccountsBaseFrom;
sql.PendingCancellationAccountsBaseFrom = sql.SuspendedAccountsBaseFrom;
sql.CountPendingCancellationAccounts = `
SELECT COUNT(DISTINCT a.id) AS CNT
` + sql.PendingCancellationAccountsBaseFrom;
sql.SelectPendingCancellationAccounts = apply(`
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      a.id AS account_id,
      CAST(NULL AS NUMBER) AS service_id,
      a.code AS account_code,
      a.accountname AS account_name,
      :p_status AS status_code,
      qpc.fromdate AS status_from_date,
      qpc.todate AS status_end_date,
      qpc.reason AS reason,
      (
        SELECT MIN(NVL(p.description, acs.productcode))
        FROM accountservices acs
        LEFT JOIN products p ON p.code = acs.productcode
        WHERE acs.accountid = a.id
          AND (:p_product IS NULL OR acs.productcode = :p_product)
          AND (:p_exclude_product IS NULL OR acs.productcode IS NULL OR acs.productcode <> :p_exclude_product)
      ) AS product,
      TO_CHAR((
        SELECT COUNT(*)
        FROM accountservices acs
        WHERE acs.accountid = a.id
      )) AS service_code,
      a.ownstatus AS service_type,
      (
        SELECT MIN(c.state)
        FROM acctcontacts c
        WHERE c.accountid = a.id
          AND (:p_region IS NULL OR UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region)))
      ) AS region,
      (
        SELECT TRIM(NVL(c.firstname,'') || ' ' || NVL(c.lastname,''))
        FROM acctcontacts c
        WHERE c.accountid = a.id
          AND ROWNUM = 1
      ) AS customer
    FROM accounts a
    INNER JOIN (
      SELECT
        ast.accountid,
        ast.fromdate,
        ast.todate,
        NVL(lt.translated_string, NVL(sr.description, TO_CHAR(ast.reason))) AS reason,
        ROW_NUMBER() OVER (
          PARTITION BY ast.accountid
          ORDER BY ast.fromdate DESC NULLS LAST
        ) AS rn
      FROM acctstatus ast
      LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
      LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'
      WHERE ast.status = :p_status
        AND ast.fromdate >= :p_from
        AND ast.fromdate < :p_to_exclusive
    ) qpc ON qpc.accountid = a.id AND qpc.rn = 1
    WHERE a.providercode = :p_provider
      AND (
            :p_region IS NULL
            OR EXISTS (
                SELECT 1 FROM acctcontacts cx
                WHERE cx.accountid = a.id
                  AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
            )
          )
      AND (
            :p_product IS NULL
            OR EXISTS (
                SELECT 1 FROM accountservices sx
                WHERE sx.accountid = a.id AND sx.productcode = :p_product
            )
          )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
      AND (
            :p_service_type IS NULL
            OR EXISTS (
                SELECT 1 FROM accountservices sx
                WHERE sx.accountid = a.id AND sx.servicetype = :p_service_type
            )
          )
      AND (
            :p_search IS NULL
            OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
            OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
            OR EXISTS (
                SELECT 1 FROM accountservices sx
                LEFT JOIN products px ON px.code = sx.productcode
                WHERE sx.accountid = a.id
                  AND (
                        UPPER(sx.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        OR UPPER(sx.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        OR UPPER(px.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                      )
            )
          )
    ORDER BY qpc.fromdate DESC, a.accountname
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`);
sql.CancellationAccountsBaseFrom = sql.SuspendedAccountsBaseFrom;
sql.CountCancellationAccounts = `
SELECT COUNT(DISTINCT a.id) AS CNT
` + sql.CancellationAccountsBaseFrom;
sql.SelectCancellationAccounts = apply(`
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      a.id AS account_id,
      CAST(NULL AS NUMBER) AS service_id,
      a.code AS account_code,
      a.accountname AS account_name,
      :p_status AS status_code,
      qc.fromdate AS status_from_date,
      qc.todate AS status_end_date,
      qc.reason AS reason,
      (
        SELECT MIN(NVL(p.description, acs.productcode))
        FROM accountservices acs
        LEFT JOIN products p ON p.code = acs.productcode
        WHERE acs.accountid = a.id
          AND (:p_product IS NULL OR acs.productcode = :p_product)
          AND (:p_exclude_product IS NULL OR acs.productcode IS NULL OR acs.productcode <> :p_exclude_product)
      ) AS product,
      TO_CHAR((
        SELECT COUNT(*)
        FROM accountservices acs
        WHERE acs.accountid = a.id
      )) AS service_code,
      a.ownstatus AS service_type,
      (
        SELECT MIN(c.state)
        FROM acctcontacts c
        WHERE c.accountid = a.id
          AND (:p_region IS NULL OR UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region)))
      ) AS region,
      (
        SELECT TRIM(NVL(c.firstname,'') || ' ' || NVL(c.lastname,''))
        FROM acctcontacts c
        WHERE c.accountid = a.id
          AND ROWNUM = 1
      ) AS customer
    FROM accounts a
    INNER JOIN (
      SELECT
        ast.accountid,
        ast.fromdate,
        ast.todate,
        NVL(lt.translated_string, NVL(sr.description, TO_CHAR(ast.reason))) AS reason,
        ROW_NUMBER() OVER (
          PARTITION BY ast.accountid
          ORDER BY ast.fromdate DESC NULLS LAST
        ) AS rn
      FROM acctstatus ast
      LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
      LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'
      WHERE ast.status = :p_status
        AND ast.fromdate >= :p_from
        AND ast.fromdate < :p_to_exclusive
    ) qc ON qc.accountid = a.id AND qc.rn = 1
    WHERE a.providercode = :p_provider
      AND (
            :p_region IS NULL
            OR EXISTS (
                SELECT 1 FROM acctcontacts cx
                WHERE cx.accountid = a.id
                  AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
            )
          )
      AND (
            :p_product IS NULL
            OR EXISTS (
                SELECT 1 FROM accountservices sx
                WHERE sx.accountid = a.id AND sx.productcode = :p_product
            )
          )
      AND (
            :p_exclude_product IS NULL
            OR NOT EXISTS (
                SELECT 1 FROM accountservices ep
                WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
            )
          )
      AND (
            :p_service_type IS NULL
            OR EXISTS (
                SELECT 1 FROM accountservices sx
                WHERE sx.accountid = a.id AND sx.servicetype = :p_service_type
            )
          )
      AND (
            :p_search IS NULL
            OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
            OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
            OR EXISTS (
                SELECT 1 FROM accountservices sx
                LEFT JOIN products px ON px.code = sx.productcode
                WHERE sx.accountid = a.id
                  AND (
                        UPPER(sx.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        OR UPPER(sx.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        OR UPPER(px.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                      )
            )
          )
    ORDER BY qc.fromdate DESC, a.accountname
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`);
sql.CompletedCancellationsTrend = apply(`
SELECT TRUNC(ast.fromdate, 'IW') AS period_start,
       COUNT(DISTINCT ast.accountid) AS value
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
WHERE a.providercode = :p_provider
  AND ast.status = :p_status
  AND ast.fromdate >= :p_from
  AND ast.fromdate < :p_to_exclusive
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.productcode = :p_product
        )
      )
  AND (
        :p_exclude_product IS NULL
        OR NOT EXISTS (
            SELECT 1 FROM accountservices ep
            WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
        )
      )
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.servicetype = :p_service_type
        )
      )
GROUP BY TRUNC(ast.fromdate, 'IW')
ORDER BY period_start`);
sql.SuspendedEventsTrend = sql.CompletedCancellationsTrend;
sql.PermanentClosedAccountsBaseFrom = sql.CancellationAccountsBaseFrom;
sql.CountPermanentClosedAccounts = sql.CountCancellationAccounts;
sql.SelectPermanentClosedAccounts = sql.SelectCancellationAccounts;
sql.PermanentClosedAccountsTrend = sql.CompletedCancellationsTrend;
sql.NewPendingCancellationsTrend = apply(`
SELECT TRUNC(ast.fromdate, 'IW') AS period_start,
       COUNT(DISTINCT ast.accountid) AS value
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
WHERE a.providercode = :p_provider
  AND ast.status = :p_status
  AND ast.fromdate >= :p_from
  AND ast.fromdate < :p_to_exclusive
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.servicetype = :p_service_type
        )
      )
GROUP BY TRUNC(ast.fromdate, 'IW')
ORDER BY period_start`);
sql.SelectSuspendedAccounts = apply(`
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      account_id, service_id, account_code, account_name, status_code,
      status_from_date, status_end_date, reason, product, service_code,
      service_type, region, customer
    FROM (
      SELECT
        a.id AS account_id,
        acs.id AS service_id,
        a.code AS account_code,
        a.accountname AS account_name,
        ast.status AS status_code,
        ast.fromdate AS status_from_date,
        ast.todate AS status_end_date,
        NVL(lt.translated_string, NVL(sr.description, TO_CHAR(ast.reason))) AS reason,
        NVL(p.description, acs.productcode) AS product,
        acs.servicecode AS service_code,
        acs.servicetype AS service_type,
        c.state AS region,
        TRIM(NVL(c.firstname,'') || ' ' || NVL(c.lastname,'')) AS customer,
        ROW_NUMBER() OVER (
          PARTITION BY a.id
          ORDER BY ast.fromdate DESC NULLS LAST, acs.id NULLS LAST, c.email NULLS LAST) AS rn
      FROM accounts a
      INNER JOIN acctstatus ast
        ON ast.accountid = a.id
       AND ast.status = :p_status
       AND ast.fromdate >= :p_from
       AND ast.fromdate < :p_to_exclusive
      LEFT JOIN accountservices acs ON acs.accountid = a.id
      LEFT JOIN products p ON p.code = acs.productcode
      LEFT JOIN acctcontacts c ON c.accountid = a.id
      LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
      LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'
      WHERE a.providercode = :p_provider
        AND (
              :p_region IS NULL
              OR EXISTS (
                  SELECT 1 FROM acctcontacts cx
                  WHERE cx.accountid = a.id
                    AND UPPER(TRIM(cx.state)) = UPPER(TRIM(:p_region))
              )
            )
        AND (
              :p_product IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.productcode = :p_product
              )
            )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
        AND (
              :p_service_type IS NULL
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  WHERE sx.accountid = a.id AND sx.servicetype = :p_service_type
              )
            )
        AND (
              :p_search IS NULL
              OR UPPER(a.code) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR UPPER(a.accountname) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
              OR EXISTS (
                  SELECT 1 FROM accountservices sx
                  LEFT JOIN products px ON px.code = sx.productcode
                  WHERE sx.accountid = a.id
                    AND (
                          UPPER(sx.servicecode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(sx.productcode) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                          OR UPPER(px.description) LIKE '%' || UPPER(TRIM(:p_search)) || '%'
                        )
              )
            )
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY status_from_date DESC, account_name
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`);
sql.StatusEventBaseFrom = apply(`
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
LEFT JOIN accountservices acs ON acs.accountid = a.id
LEFT JOIN products p ON p.code = acs.productcode
LEFT JOIN acctcontacts c ON c.accountid = a.id
LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'
WHERE a.providercode = :p_provider
  AND ast.status = :p_status
  AND ast.fromdate >= :p_from
  AND ast.fromdate <= :p_to
  AND (:p_region IS NULL OR UPPER(TRIM(c.state)) = UPPER(:p_region))
  AND (:p_product IS NULL OR acs.productcode = :p_product)
  AND (:p_exclude_product IS NULL OR acs.productcode IS NULL OR acs.productcode <> :p_exclude_product)
  AND (:p_service_type IS NULL OR acs.servicetype = :p_service_type)
  AND (:p_search IS NULL
       OR UPPER(a.code) LIKE '%' || UPPER(:p_search) || '%'
       OR UPPER(a.accountname) LIKE '%' || UPPER(:p_search) || '%'
       OR UPPER(acs.productcode) LIKE '%' || UPPER(:p_search) || '%'
       OR UPPER(p.description) LIKE '%' || UPPER(:p_search) || '%')`);
sql.CountStatusEvents = `
SELECT COUNT(DISTINCT ast.accountid || '|' || TO_CHAR(ast.fromdate, 'YYYYMMDDHH24MISS') || '|' || NVL(TO_CHAR(acs.id), '0')) AS CNT
` + sql.StatusEventBaseFrom;
sql.SelectStatusEvents = `
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      account_id, service_id, account_code, account_name, status_code,
      status_from_date, status_end_date, reason, product, service_code,
      service_type, region, customer
    FROM (
      SELECT
        a.id AS account_id,
        acs.id AS service_id,
        a.code AS account_code,
        a.accountname AS account_name,
        ast.status AS status_code,
        ast.fromdate AS status_from_date,
        ast.todate AS status_end_date,
        NVL(lt.translated_string, NVL(sr.description, TO_CHAR(ast.reason))) AS reason,
        NVL(p.description, acs.productcode) AS product,
        acs.servicecode AS service_code,
        acs.servicetype AS service_type,
        c.state AS region,
        TRIM(NVL(c.firstname,'') || ' ' || NVL(c.lastname,'')) AS customer,
        ROW_NUMBER() OVER (
          PARTITION BY a.id, ast.fromdate, NVL(acs.id, 0)
          ORDER BY c.email NULLS LAST) AS rn
      ` + sql.StatusEventBaseFrom + `
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY status_from_date DESC, account_name
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`;
sql.StatusHistoryBaseFrom = apply(`
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
LEFT JOIN accountservices acs ON acs.accountid = a.id
LEFT JOIN products p ON p.code = acs.productcode
LEFT JOIN acctcontacts c ON c.accountid = a.id
LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'
WHERE a.providercode = :p_provider
  AND ast.fromdate >= :p_from
  AND ast.fromdate <= :p_to
  AND (:p_status IS NULL OR ast.status = :p_status)
  AND (:p_region IS NULL OR UPPER(TRIM(c.state)) = UPPER(:p_region))
  AND (:p_product IS NULL OR acs.productcode = :p_product)
  AND (:p_exclude_product IS NULL OR acs.productcode IS NULL OR acs.productcode <> :p_exclude_product)
  AND (:p_service_type IS NULL OR acs.servicetype = :p_service_type)
  AND (:p_search IS NULL
       OR UPPER(a.code) LIKE '%' || UPPER(:p_search) || '%'
       OR UPPER(a.accountname) LIKE '%' || UPPER(:p_search) || '%'
       OR UPPER(acs.productcode) LIKE '%' || UPPER(:p_search) || '%'
       OR UPPER(p.description) LIKE '%' || UPPER(:p_search) || '%')`);
sql.CountStatusHistory = `
SELECT COUNT(DISTINCT ast.accountid || '|' || TO_CHAR(ast.fromdate, 'YYYYMMDDHH24MISS') || '|' || NVL(TO_CHAR(acs.id), '0')) AS CNT
` + sql.StatusHistoryBaseFrom;
sql.SelectStatusHistory = `
SELECT * FROM (
  SELECT inner_q.*, ROWNUM AS rnum FROM (
    SELECT
      account_id, service_id, account_code, account_name, status_code,
      status_from_date, status_end_date, reason, product, service_code,
      service_type, region, customer
    FROM (
      SELECT
        a.id AS account_id,
        acs.id AS service_id,
        a.code AS account_code,
        a.accountname AS account_name,
        ast.status AS status_code,
        ast.fromdate AS status_from_date,
        ast.todate AS status_end_date,
        NVL(lt.translated_string, NVL(sr.description, TO_CHAR(ast.reason))) AS reason,
        NVL(p.description, acs.productcode) AS product,
        acs.servicecode AS service_code,
        acs.servicetype AS service_type,
        c.state AS region,
        TRIM(NVL(c.firstname,'') || ' ' || NVL(c.lastname,'')) AS customer,
        ROW_NUMBER() OVER (
          PARTITION BY a.id, ast.fromdate, NVL(acs.id, 0)
          ORDER BY c.email NULLS LAST) AS rn
      ` + sql.StatusHistoryBaseFrom + `
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY status_from_date DESC
  ) inner_q
  WHERE ROWNUM <= :p_offset + :p_page_size
)
WHERE rnum > :p_offset`;
sql.ActivationTrend = apply(`
SELECT TRUNC(a.registrationdate, 'IW') AS period_start,
       COUNT(DISTINCT a.id) AS value
FROM accounts a
WHERE a.providercode = :p_provider
  AND a.registrationdate >= :p_from
  AND a.registrationdate < :p_to_exclusive
  AND (
        :p_region IS NULL
        OR EXISTS (
            SELECT 1 FROM acctcontacts c
            WHERE c.accountid = a.id
              AND UPPER(TRIM(c.state)) = UPPER(TRIM(:p_region))
        )
      )
  AND (
        :p_product IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.productcode = :p_product
        )
      )
AND (
      :p_exclude_product IS NULL
      OR NOT EXISTS (
          SELECT 1 FROM accountservices ep
          WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
      )
)
  AND (
        :p_service_type IS NULL
        OR EXISTS (
            SELECT 1 FROM accountservices acs
            WHERE acs.accountid = a.id AND acs.servicetype = :p_service_type
        )
      )
GROUP BY TRUNC(a.registrationdate, 'IW')
ORDER BY period_start`);
sql.CancellationTrend = apply(`
SELECT TRUNC(ast.fromdate, 'IW') AS period_start,
       COUNT(DISTINCT ast.accountid || '|' || TO_CHAR(ast.fromdate, 'YYYYMMDDHH24MISS')) AS value
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
LEFT JOIN accountservices acs ON acs.accountid = a.id
LEFT JOIN acctcontacts c ON c.accountid = a.id
WHERE a.providercode = :p_provider
  AND ast.status = :p_status
  AND ast.fromdate >= :p_from
  AND ast.fromdate <= :p_to
  AND (:p_region IS NULL OR UPPER(TRIM(c.state)) = UPPER(:p_region))
  AND (:p_product IS NULL OR acs.productcode = :p_product)
  AND (:p_exclude_product IS NULL OR acs.productcode IS NULL OR acs.productcode <> :p_exclude_product)
  AND (:p_service_type IS NULL OR acs.servicetype = :p_service_type)
GROUP BY TRUNC(ast.fromdate, 'IW')
ORDER BY period_start`);
sql.StatusDistribution = apply(`
SELECT ast.status AS label,
       COUNT(DISTINCT ast.accountid || '|' || TO_CHAR(ast.fromdate, 'YYYYMMDDHH24MISS')) AS value
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
WHERE a.providercode = :p_provider
  AND ast.fromdate >= :p_from
  AND ast.fromdate <= :p_to
  AND (
        :p_exclude_product IS NULL
        OR NOT EXISTS (
            SELECT 1 FROM accountservices ep
            WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
        )
      )
GROUP BY ast.status
ORDER BY value DESC`);
sql.RegionAnalysis = apply(`
SELECT NVL(region, 'Unknown') AS label,
       COUNT(DISTINCT account_id) AS value
FROM (
  SELECT a.id AS account_id,
         c.state AS region,
         ROW_NUMBER() OVER (PARTITION BY a.id ORDER BY c.email NULLS LAST) AS rn
  FROM accounts a
  LEFT JOIN acctcontacts c ON c.accountid = a.id
  WHERE a.providercode = :p_provider
    AND a.registrationdate >= :p_from
    AND a.registrationdate < :p_to_exclusive
    AND (
          :p_exclude_product IS NULL
          OR NOT EXISTS (
              SELECT 1 FROM accountservices ep
              WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
          )
        )
) ranked
WHERE ranked.rn = 1
GROUP BY NVL(region, 'Unknown')
ORDER BY value DESC`);
sql.ProductAnalysis = apply(`
SELECT NVL(acs.productcode, 'Unknown') AS label,
       COUNT(DISTINCT a.id) AS value
FROM accounts a
LEFT JOIN accountservices acs ON acs.accountid = a.id
WHERE a.providercode = :p_provider
  AND a.registrationdate >= :p_from
  AND a.registrationdate < :p_to_exclusive
  AND (:p_product IS NULL OR acs.productcode = :p_product)
  AND (:p_exclude_product IS NULL OR acs.productcode IS NULL OR acs.productcode <> :p_exclude_product)
GROUP BY NVL(acs.productcode, 'Unknown')
ORDER BY value DESC`);
sql.CancellationByReason = apply(`
SELECT NVL(lt.translated_string, NVL(sr.description, NVL(TO_CHAR(ast.reason), 'Unknown'))) AS label,
       COUNT(DISTINCT ast.accountid || '|' || TO_CHAR(ast.fromdate, 'YYYYMMDDHH24MISS')) AS value
FROM acctstatus ast
INNER JOIN accounts a ON a.id = ast.accountid
LEFT JOIN statreason sr ON sr.reasonnum = ast.reason
LEFT JOIN lang_translations lt ON lt.numeric_id = TO_NUMBER(sr.descr) AND LOWER(lt.iso3code) = 'eng'
WHERE a.providercode = :p_provider
  AND ast.status = :p_status
  AND ast.fromdate >= :p_from
  AND ast.fromdate <= :p_to
  AND (
        :p_exclude_product IS NULL
        OR NOT EXISTS (
            SELECT 1 FROM accountservices ep
            WHERE ep.accountid = a.id AND ep.productcode = :p_exclude_product
        )
      )
GROUP BY NVL(lt.translated_string, NVL(sr.description, NVL(TO_CHAR(ast.reason), 'Unknown')))
ORDER BY value DESC`);
sql.FilterRegions = `
SELECT DISTINCT c.state AS value
FROM acctcontacts c
INNER JOIN accounts a ON a.id = c.accountid
WHERE a.providercode = :p_provider AND c.state IS NOT NULL
ORDER BY c.state`;
sql.FilterProducts = `
SELECT DISTINCT acs.productcode AS value
FROM accountservices acs
INNER JOIN accounts a ON a.id = acs.accountid
WHERE a.providercode = :p_provider AND acs.productcode IS NOT NULL
  AND acs.productcode <> 'ICENP_MASTER'
ORDER BY acs.productcode`;
sql.FilterServiceTypes = `
SELECT DISTINCT acs.servicetype AS value
FROM accountservices acs
INNER JOIN accounts a ON a.id = acs.accountid
WHERE a.providercode = :p_provider AND acs.servicetype IS NOT NULL
ORDER BY acs.servicetype`;

module.exports = sql;
