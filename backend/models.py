from sqlalchemy import Column, Integer, String, Boolean, JSON, ForeignKey, DateTime
from database import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    mailid = Column(String, unique=True, index=True)
    empCode = Column(String)
    mobile = Column(String)
    role = Column(String)
    department = Column(String)
    departmentRole = Column(String, nullable=True)
    password = Column(String)
    status = Column(String)
    firstLogin = Column(Boolean, default=True)
    mailAccess = Column(Boolean, default=False)
    reportingTo = Column(String, nullable=True)
    reportingRole = Column(String, nullable=True)
    securityQuestions = Column(JSON, nullable=True)

class Role(Base):
    __tablename__ = "roles"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True)
    level = Column(Integer)

class Category(Base):
    __tablename__ = "categories"
    id = Column(Integer, primary_key=True, index=True)
    value = Column(String, unique=True)
    label = Column(String)

class Department(Base):
    __tablename__ = "departments"
    id = Column(Integer, primary_key=True, index=True)
    value = Column(String, unique=True)
    label = Column(String)

class AssetRequest(Base):
    __tablename__ = "asset_requests"
    id = Column(String, primary_key=True, index=True)
    item = Column(String)
    category = Column(String)
    amount = Column(Integer, default=0)
    justification = Column(String)
    requestedBy = Column(Integer, ForeignKey("users.id"))
    forwardedTo = Column(JSON, nullable=True)
    routedTo = Column(JSON, nullable=True)
    status = Column(String)
    handledBy = Column(JSON, default=list)
    votes = Column(JSON, default=dict)
    approverSelections = Column(JSON, default=dict)
    commentsHistory = Column(JSON, default=list)
    attachments = Column(JSON, default=list)
    approvalSequence = Column(JSON, nullable=True)
    currentStep = Column(Integer, default=1)
    createdAt = Column(String)
    updatedAt = Column(String)


class PasswordResetOtp(Base):
    __tablename__ = "password_reset_otps"
    id = Column(Integer, primary_key=True, index=True)
    userId = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    otpHash = Column(String, default="")
    resetTokenHash = Column(String, nullable=True)
    attempts = Column(Integer, default=0)
    expiresAt = Column(DateTime)
    resetExpiresAt = Column(DateTime, nullable=True)
    createdAt = Column(DateTime)
