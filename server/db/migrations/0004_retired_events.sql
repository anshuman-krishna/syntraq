-- v1 let a webhook listen for everything ('*') and for events that are gone since. a
-- webhook left with nothing to listen for is switched off.
UPDATE webhooks SET event_types = '["shift.created","shift.updated","shift.completed","shift.cancelled","employee.created","employee.updated","vehicle.status_changed","approval.created","approval.resolved","workflow.completed"]'
WHERE json_valid(event_types) AND EXISTS (SELECT 1 FROM json_each(event_types) WHERE value = '*');

UPDATE webhooks SET event_types = (
  SELECT json_group_array(value) FROM json_each(webhooks.event_types) WHERE value IN (
    'shift.created', 'shift.updated', 'shift.completed', 'shift.cancelled', 'employee.created', 'employee.updated',
    'vehicle.status_changed', 'approval.created', 'approval.resolved', 'workflow.completed'
  )
) WHERE json_valid(event_types);

UPDATE webhooks SET active = 0 WHERE event_types = '[]';

-- a rule can tell someone, and nothing else. one that did something else, or waits for an
-- event that is gone, stays in the list switched off.
UPDATE automations SET active = 0 WHERE trigger NOT IN (
  'shift.created', 'shift.updated', 'shift.completed', 'shift.cancelled', 'employee.created', 'employee.updated',
  'vehicle.status_changed', 'approval.created', 'approval.resolved', 'workflow.completed'
) OR json_valid(actions) AND NOT EXISTS (
  SELECT 1 FROM json_each(actions) WHERE value ->> '$.type' = 'send_notification' AND value ->> '$.config.userId' IS NOT NULL
);
