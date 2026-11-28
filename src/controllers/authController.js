import bcrypt from 'bcrypt';
import createHttpError from 'http-errors';
import { isValidObjectId } from 'mongoose';
import jwt from 'jsonwebtoken';
import handlebars from 'handlebars';
import path from 'node:path';
import fs from 'node:fs/promises';
import { User } from '../models/user.js';
import { Session } from '../models/session.js';
import { createSession, setSessionCookies, SESSION_COOKIE_OPTIONS } from '../services/auth.js';
import { sendEmail } from '../utils/sendMail.js';

const EMAIL_IN_USE = 'Email in use';
const INVALID_CREDENTIALS = 'Invalid credentials';
const SESSION_NOT_FOUND = 'Session not found';

export const registerUser = async (req, res) => {
  const { username, email, password } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw createHttpError(400, EMAIL_IN_USE);
  }

  const hashPassword = await bcrypt.hash(password, 10);
  let newUser;

  try {
    newUser = await User.create({ username, email, password: hashPassword });
  } catch(error) {
    if (error.code === 11000) {
      throw createHttpError(400, EMAIL_IN_USE);
    }

    throw error;
  }

  const newSession = await createSession(newUser._id);

  setSessionCookies(res, newSession);

  res.status(201).json(newUser);
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw createHttpError(401, INVALID_CREDENTIALS);
  }

//  await Session.deleteOne({ userId: user._id });
  await Session.deleteMany({ userId: user._id });

  const newSession = await createSession(user._id);
  setSessionCookies(res, newSession);

  res.status(200).json(user);
};

export const logoutUser = async (req, res) => {
  const { sessionId } = req.cookies || {};

  if (typeof sessionId === 'string' && isValidObjectId(sessionId)) {
    await Session.deleteOne({ _id: sessionId });
  }

  res.clearCookie('sessionId', SESSION_COOKIE_OPTIONS);
  res.clearCookie('accessToken', SESSION_COOKIE_OPTIONS);
  res.clearCookie('refreshToken', SESSION_COOKIE_OPTIONS);

  res.status(204).send();
};

export const refreshUserSession = async (req, res) => {
  const { sessionId, refreshToken } = req.cookies;

  if (
    typeof sessionId !== 'string' ||
    !isValidObjectId(sessionId) ||
    typeof refreshToken !== 'string' ||
    !refreshToken
  ) {
    throw createHttpError(401, 'Missing session credentials');
  }

  const session = await Session.findOne({ _id: sessionId, refreshToken });
  if (!session) {
    throw createHttpError(401, SESSION_NOT_FOUND);
  }

  const isRefreshTokenExpired = (session.refreshTokenValidUntil < new Date());

  if (isRefreshTokenExpired) {
    await session.deleteOne();

    res.clearCookie('sessionId', SESSION_COOKIE_OPTIONS);
    res.clearCookie('accessToken', SESSION_COOKIE_OPTIONS);
    res.clearCookie('refreshToken', SESSION_COOKIE_OPTIONS);

    throw createHttpError(401, 'Session token expired');
  }
/*
  const { deletedCount } = await session.deleteOne();
  if (deletedCount === 0) {
    throw createHttpError(401, SESSION_NOT_FOUND);
  }
*/
  await session.deleteOne();

  const newSession = await createSession(session.userId);
  setSessionCookies(res, newSession);

  res.status(200).json({ message: 'Session refreshed' });
};

export const requestResetEmail = async (req, res) => {
  const { email } = req.body;
/* this is for testing only
  const isProd = process.env.NODE_ENV === 'production';
*/
  const user = await User.findOne({ email });

  if (!user) {
    return res.status(200).json({
      message: 'Password reset email sent successfully'
    });
  }
/* this is for testing only
  if (!user) {
    if (isProd) {
      return res.status(200).json({
        message: 'Password reset email sent successfully'
      });
    } else {
      throw createHttpError(500, 'User not found');
    }
  }
*/
  const resetToken = jwt.sign(
    { sub: user._id, email },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );
/* this is for testing only
  if (!isProd) {
    console.log(`ResetToken is ${resetToken}`);
  }
*/
  const templatePath = path.resolve('src/templates/reset-password-email.html');

  const templateSource = await fs.readFile(templatePath, 'utf-8');

  const template = handlebars.compile(templateSource);

  const html = template({
    name: user.username,
    link: `${process.env.FRONTEND_DOMAIN}/reset-password?token=${resetToken}`
  });

  try {
    await sendEmail({
      from: process.env.SMTP_FROM,
      to: email,
      subject: 'Reset your password',
      html
    });
  } catch {
    throw createHttpError(500, 'Failed to send the email, please, try again later.');
/* this is for testing only
    } catch(error) {
    if (isProd) {
      throw createHttpError(500, 'Failed to send the email, please, try again later.');
    } else {
      throw createHttpError(500, error.message);
    }
*/
  }

  res.status(200).json({
    message: 'Password reset email sent successfully'
  });
};

export const resetPassword = async (req, res) => {
  const { token, password } = req.body;

  let payload;

  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw createHttpError(401, 'Invalid or expired token');
  }

  const user = await User.findOne({ _id: payload.sub, email: payload.email });
  if (!user) {
    throw createHttpError(404, 'User not found');
  }
  const hashedPassword = await bcrypt.hash(password, 10);

  await User.updateOne({ _id: user._id }, { password: hashedPassword });

  await Session.deleteMany({ userId: user._id });

  res.status(200).json({
    message: 'Password reset successfully'
  });
};
