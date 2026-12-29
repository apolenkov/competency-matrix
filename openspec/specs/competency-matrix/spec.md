# Competency matrix

## Purpose

A team can assess skills, review changes and export results using a local database.

## Requirements

### Requirement: Fresh installation

The application SHALL initialize an empty database from one schema and a fictional catalog. CATALOG_DATA_DIR selects an external catalog. Reopening the database SHALL preserve manual changes.

#### Scenario: Reopen

- WHEN initialization runs twice with the same migration
- THEN only one receipt exists and saved weights stay unchanged

#### Scenario: Migration mismatch

- WHEN the recorded migration has different contents
- THEN initialization stops before changing user data

### Requirement: Assessment history

Self-assessments SHALL save without sending. A restore SHALL create a revision. A retry of a recorded operation SHALL return its revision without overwriting later edits.

#### Scenario: Self-assessment readiness

- WHEN an employee fills the last required answer
- THEN the sheet becomes ready automatically and the employee receives no manual recall action
- WHEN the employee clears a required answer before discussion
- THEN the sheet stops being ready without changing the reviewer’s answers

#### Scenario: Delayed retry

- WHEN an earlier request is retried after another edit
- THEN its original revision is returned and the later edit stays current

#### Scenario: Reused identifier

- WHEN a request identifier is reused for a different edit
- THEN the change is refused

### Requirement: Data integrity

Only one assessment period SHALL be open. Live directory names SHALL be unique within a directory. An administrator draft SHALL keep its undo state separate from the correction log.

#### Scenario: Restore an invalid record

- WHEN the stored payload has an unknown version or invalid structure
- THEN restoration is refused without changing the item
