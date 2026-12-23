from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class Stamp:
    user_id: int
    now: datetime

    def added(self) -> dict[str, object]:
        return {"created_at": self.now, "created_by": self.user_id, **self.changed()}

    def changed(self) -> dict[str, object]:
        return {"updated_at": self.now, "updated_by": self.user_id}
