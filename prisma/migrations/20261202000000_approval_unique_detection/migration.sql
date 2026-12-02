DELETE a
FROM approvals a
JOIN approvals b
  ON a.`detectionId` = b.`detectionId`
 AND (a.`requestedAt` > b.`requestedAt`
      OR (a.`requestedAt` = b.`requestedAt` AND a.id > b.id));

CREATE UNIQUE INDEX approvals_detectionId_key ON approvals(`detectionId`);

ALTER TABLE approvals DROP INDEX approvals_detectionId_idx;
