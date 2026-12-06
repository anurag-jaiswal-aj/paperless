# 02. Public Unavailable-State Tests

Added `M13.1` test in `client/src/pages/PublicForm.test.jsx` verifying:
- `NOT_OPEN_YET` renders `'This form is not open yet.'` with no submit button.
- `SCHEDULE_CLOSED` renders custom `closedMessage` with no submit button.
- `MAX_RESPONSES_REACHED` renders default closed message with no submit button.
