# 06. Response Deletion Regression

Verified `Responses.jsx:949` calls `api.delete('/api/responses/${id}/${targetId}')` and `Responses.test.jsx` (`M13` test) asserts the `/api/responses/...` path.
