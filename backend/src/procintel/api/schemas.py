"""Request bodies."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Login(BaseModel):
    """Sign-in details."""
    username: str = Field(min_length=1, max_length=60, description="Account name.")
    password: str = Field(min_length=1, max_length=200, description="Account password.")
    portal: Literal["planner", "admin"] | None = Field(default=None, description="Which sign-in page was used: planner admits planner accounts only, admin admits admins only; empty accepts either.")   # the sign-in page used; it admits only its roles


class SignUp(BaseModel):
    """A request for a planner account; an admin approves it before it can sign in."""
    username: str = Field(min_length=1, max_length=60, description="Wanted account name, 1 to 60 characters.")
    password: str = Field(min_length=1, max_length=200, description="Wanted password; it is checked for strength.")


class NewUser(BaseModel):
    """A new account created by an admin."""
    username: str = Field(min_length=1, max_length=60, description="Account name, 1 to 60 characters.")
    password: str = Field(min_length=1, max_length=200, description="Initial password; it is checked for strength.")
    role: Literal["planner", "admin"] = Field(default="planner", description="planner can plan and ask; admin can also change settings, data and users.")


class UserUpdate(BaseModel):
    """Changes to an existing account; fields left out stay as they are."""
    role: Literal["planner", "admin"] | None = Field(default=None, description="New role: planner or admin.")
    active: bool | None = Field(default=None, description="False blocks the account from signing in; true allows it again.")
    password: str | None = Field(default=None, max_length=200, description="New password, checked for strength.")
